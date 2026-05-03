import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Platform,
  Linking,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";

import { useColors } from "@/hooks/useColors";
import { Eyebrow } from "@/components/Eyebrow";
import { HairlineDivider } from "@/components/HairlineDivider";
import { PrintHeader } from "@/components/PrintHeader";
import { SERIF, SERIF_ITALIC, INTER_SB, INTER_MED } from "@/constants/fonts";
import {
  getHang,
  recoverHang,
  type RecoverHangResult,
} from "@workspace/api-client-react";

type Mode = "menu" | "draft" | "reschedule" | "downgrade" | "snooze" | "done";

const SNOOZE_OPTIONS = [1, 2, 4, 8] as const;

export default function HangRecoverScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<Mode>("menu");
  const [draft, setDraft] = useState<string>("");
  const [doneSummary, setDoneSummary] = useState<string>("");

  const { data: hang, isLoading } = useQuery({
    queryKey: ["hang", id],
    queryFn: () => getHang(parseInt(id)),
  });

  const recoverMutation = useMutation({
    mutationFn: (body: Parameters<typeof recoverHang>[1]) => recoverHang(parseInt(id), body),
    onSuccess: async (result: RecoverHangResult) => {
      await queryClient.invalidateQueries({ queryKey: ["hangs"] });
      await queryClient.invalidateQueries({ queryKey: ["hang", id] });
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      if (result.draftedMessage) {
        setDraft(result.draftedMessage);
        setMode("draft");
        return;
      }
      if (result.newHangId) {
        router.replace(`/hang/${result.newHangId}` as Href);
        return;
      }
      if (result.snoozedUntil) {
        const until = new Date(result.snoozedUntil).toLocaleDateString();
        setDoneSummary(`Snoozed. We'll resurface this in your contact card after ${until}.`);
        setMode("done");
        return;
      }
      if (result.action === "downgrade_async") {
        setDoneSummary(
          "Downgraded to an async ritual. We'll nudge you to send a voice memo or photo this week instead of forcing another date.",
        );
        setMode("done");
        return;
      }
      if (result.action === "dismiss") {
        setDoneSummary("Dismissed. Drift won't be aggravated by this cancellation.");
        setMode("done");
        return;
      }
    },
    onError: () => Alert.alert("Hmm.", "Couldn't process that. Try again?"),
  });

  const firstName = hang?.invitations?.[0]?.contact?.name?.split(" ")[0] ?? "them";
  const phone = hang?.invitations?.[0]?.contact?.phone;

  const copyDraft = useCallback(async () => {
    await Clipboard.setStringAsync(draft);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert("Copied", "Draft is on your clipboard.");
  }, [draft]);

  const sendDraftViaSms = useCallback(async () => {
    if (!phone) {
      await copyDraft();
      return;
    }
    const body = encodeURIComponent(draft);
    const cleaned = phone.replace(/[^\d+]/g, "");
    const url =
      Platform.OS === "ios" ? `sms:${cleaned}&body=${body}` : `sms:${cleaned}?body=${body}`;
    const ok = await Linking.canOpenURL(url);
    if (ok) {
      await Linking.openURL(url);
    } else {
      await copyDraft();
    }
  }, [phone, draft, copyDraft]);

  if (isLoading || !hang) {
    return (
      <View style={[styles.center, { backgroundColor: colors.ink }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  const cancelledByLabel = hang.cancelledBy === "host" ? "you bailed" : "they couldn't make it";
  const activityWord =
    hang.activityTitle?.trim() ||
    (hang.activityType && hang.activityType !== "talk" ? `the ${hang.activityType}` : "the plan");

  return (
    <>
      <Stack.Screen
        options={{
          title: "Recover",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <ScrollView
        style={{ backgroundColor: colors.ink }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 60 }}
        testID="recover-scroll"
      >
        <PrintHeader title="Recover" eyebrow="THE CREW · NO-FAULT REBOOK" />
        <View style={{ paddingHorizontal: 22, paddingTop: 6 }}>
          <Eyebrow>RECOVER · NO FAULT</Eyebrow>
          <Text style={[styles.headline, { color: colors.paper }]}>
            {firstName} & {activityWord} got dropped — here's a clean way back.
          </Text>
          <Text style={[styles.sub, { color: colors.stone }]}>
            Cancelled because {cancelledByLabel}. The plan stays in your history; drift doesn't grow
            because of it. Pick a path:
          </Text>
        </View>

        <View style={{ height: 18 }} />
        <HairlineDivider />

        {mode === "menu" && (
          <View style={{ paddingHorizontal: 22, paddingTop: 8 }}>
            <ActionButton
              testID="action-draft"
              eyebrow="OPTION 01"
              title="Draft a no-fault rebook text"
              body={`A short, no-apology line re-pitching ${activityWord} for another day. AI does the wording; you decide whether to send.`}
              onPress={() =>
                recoverMutation.mutate({ action: "draft_message" })
              }
              loading={
                recoverMutation.isPending && recoverMutation.variables?.action === "draft_message"
              }
            />
            <HairlineDivider />
            <ActionButton
              testID="action-reschedule"
              eyebrow="OPTION 02"
              title="Reschedule (same crew, same activity)"
              body="Spins up a new hang draft pre-filled with everyone and the activity. Pick a new time, send fresh invites."
              onPress={() => recoverMutation.mutate({ action: "reschedule" })}
              loading={
                recoverMutation.isPending && recoverMutation.variables?.action === "reschedule"
              }
            />
            <HairlineDivider />
            <ActionButton
              testID="action-downgrade"
              eyebrow="OPTION 03"
              title="Downgrade to an async ritual"
              body="Skip rebooking. We'll nudge you to send a voice memo, a photo, or a thinking-of-you line this week instead."
              onPress={() => recoverMutation.mutate({ action: "downgrade_async" })}
              loading={
                recoverMutation.isPending && recoverMutation.variables?.action === "downgrade_async"
              }
            />
            <HairlineDivider />
            <View style={{ paddingTop: 14 }}>
              <Eyebrow>OPTION 04 · SNOOZE</Eyebrow>
              <Text style={[styles.actionTitle, { color: colors.paper }]}>
                Park it for a few weeks
              </Text>
              <Text style={[styles.actionBody, { color: colors.stone }]}>
                Hide the "needs rebook" badge for a stretch. We'll resurface it on their contact
                card when the timer's up.
              </Text>
              <View style={styles.snoozeRow}>
                {SNOOZE_OPTIONS.map((w) => (
                  <TouchableOpacity
                    key={w}
                    style={[styles.snoozePill, { borderColor: colors.ink2 }]}
                    onPress={() => recoverMutation.mutate({ action: "snooze", snoozeWeeks: w })}
                    testID={`snooze-${w}`}
                    disabled={recoverMutation.isPending}
                  >
                    <Text style={[styles.snoozePillText, { color: colors.paper }]}>{w}W</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <HairlineDivider />
            <TouchableOpacity
              style={[styles.dismissBtn, { borderColor: colors.ink2 }]}
              onPress={() => recoverMutation.mutate({ action: "dismiss" })}
              testID="action-dismiss"
              disabled={recoverMutation.isPending}
            >
              <Text style={[styles.dismissText, { color: colors.stone }]}>
                ✕ DISMISS · NO REBOOK NEEDED
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {mode === "draft" && (
          <View style={{ paddingHorizontal: 22, paddingTop: 18 }}>
            <Eyebrow>DRAFT · EDIT BEFORE SENDING</Eyebrow>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              multiline
              style={[
                styles.draftInput,
                {
                  color: colors.paper,
                  borderColor: colors.ink2,
                  backgroundColor: colors.ink2,
                },
              ]}
              testID="draft-input"
            />
            <View style={styles.draftActions}>
              <TouchableOpacity
                style={[styles.primaryBtn, { borderColor: colors.terracotta }]}
                onPress={sendDraftViaSms}
                testID="send-draft-sms"
              >
                <Text style={[styles.primaryBtnText, { color: colors.terracotta }]}>
                  → SEND VIA SMS
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondaryBtn, { borderColor: colors.ink2 }]}
                onPress={copyDraft}
                testID="copy-draft"
              >
                <Text style={[styles.secondaryBtnText, { color: colors.paper }]}>⎘ COPY</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity onPress={() => setMode("menu")} style={{ paddingTop: 18 }}>
              <Text style={[styles.backText, { color: colors.stone }]}>← BACK TO OPTIONS</Text>
            </TouchableOpacity>
          </View>
        )}

        {mode === "done" && (
          <View style={{ paddingHorizontal: 22, paddingTop: 18 }}>
            <Eyebrow>DONE</Eyebrow>
            <Text style={[styles.doneText, { color: colors.paper }]}>{doneSummary}</Text>
            <TouchableOpacity
              style={[styles.primaryBtn, { borderColor: colors.terracotta, marginTop: 18 }]}
              onPress={() => router.replace(`/hang/${id}` as Href)}
              testID="done-back"
            >
              <Text style={[styles.primaryBtnText, { color: colors.terracotta }]}>← BACK</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </>
  );
}

function ActionButton({
  eyebrow,
  title,
  body,
  onPress,
  loading,
  testID,
}: {
  eyebrow: string;
  title: string;
  body: string;
  onPress: () => void;
  loading?: boolean;
  testID?: string;
}) {
  const colors = useColors();
  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={onPress}
      disabled={loading}
      style={{ paddingVertical: 18 }}
      testID={testID}
    >
      <Eyebrow>{eyebrow}</Eyebrow>
      <Text style={[styles.actionTitle, { color: colors.paper }]}>
        {title} {loading ? "…" : ""}
      </Text>
      <Text style={[styles.actionBody, { color: colors.stone }]}>{body}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  headline: {
    fontSize: 26,
    fontFamily: SERIF,
    lineHeight: 32,
    letterSpacing: -0.4,
    marginTop: 8,
  },
  sub: {
    fontSize: 14,
    fontFamily: SERIF_ITALIC,
    lineHeight: 20,
    marginTop: 12,
  },
  actionTitle: {
    fontSize: 19,
    fontFamily: SERIF,
    letterSpacing: -0.2,
    marginTop: 6,
  },
  actionBody: {
    fontSize: 13,
    fontFamily: SERIF,
    lineHeight: 19,
    marginTop: 6,
  },
  snoozeRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  snoozePill: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
  },
  snoozePillText: { fontSize: 12, fontFamily: INTER_SB, letterSpacing: 1.4 },
  dismissBtn: {
    marginTop: 18,
    paddingVertical: 14,
    borderWidth: 1,
    alignItems: "center",
  },
  dismissText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  draftInput: {
    minHeight: 160,
    fontFamily: SERIF,
    fontSize: 15,
    lineHeight: 22,
    padding: 14,
    borderWidth: 1,
    marginTop: 8,
    textAlignVertical: "top",
  },
  draftActions: { flexDirection: "row", gap: 10, marginTop: 14 },
  primaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  primaryBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  secondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  secondaryBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  doneText: { fontSize: 16, fontFamily: SERIF, lineHeight: 23, marginTop: 12 },
  backText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
