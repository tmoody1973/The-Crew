import React, { useState } from "react";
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
} from "react-native";
import { useLocalSearchParams, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { getInvitationByToken, submitRsvp } from "@workspace/api-client-react";
import type { RsvpBody } from "@workspace/api-client-react";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { FauxBrowserBar } from "@/components/FauxBrowserBar";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB, INTER_MED } from "@/constants/fonts";

const RSVP_OPTIONS: Array<{ value: "yes" | "no" | "proposed_other"; glyph: string; label: string; hint: string }> = [
  { value: "yes", glyph: "◆", label: "Yes — I'll be there", hint: "count me in" },
  { value: "proposed_other", glyph: "↺", label: "Yes, but a different time", hint: "suggest an alternate" },
  { value: "no", glyph: "◇", label: "Can't this weekend", hint: "next time" },
];

export default function RSVPScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [selectedStatus, setSelectedStatus] = useState<"yes" | "no" | "proposed_other" | null>(null);
  const [alternateProposal, setAlternateProposal] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const { data: invitation, isLoading } = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => getInvitationByToken(token),
    enabled: !!token,
  });

  const rsvpMutation = useMutation({
    mutationFn: (body: RsvpBody) => submitRsvp(token, body),
    onSuccess: async () => {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSubmitted(true);
    },
    onError: () => Alert.alert("Error", "Could not submit your RSVP. Please try again."),
  });

  const handleSubmit = async () => {
    if (!selectedStatus) {
      Alert.alert("Please select a response");
      return;
    }
    if (selectedStatus === "proposed_other" && !alternateProposal.trim()) {
      Alert.alert("Please suggest an alternate time");
      return;
    }
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    rsvpMutation.mutate({
      status: selectedStatus,
      proposedAlternate: selectedStatus === "proposed_other" ? alternateProposal.trim() : undefined,
    });
  };

  const formatDate = (d: string | null | undefined) => {
    if (!d) return "Time TBD";
    return new Date(d).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const topPad = Platform.OS === "web" ? 32 : insets.top;

  if (isLoading) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  if (!invitation) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink }]}>
        <Text style={[styles.errorText, { color: colors.paper }]}>Invitation not found.</Text>
        <Text style={[styles.errorSub, { color: colors.stone }]}>
          This link may have expired or been revoked.
        </Text>
      </View>
    );
  }

  if (submitted) {
    const option = RSVP_OPTIONS.find((o) => o.value === selectedStatus);
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={[styles.container, { backgroundColor: colors.ink }]}>
          <View style={{ paddingTop: topPad }}>
            <StatusBar9to41 title="RSVP" />
          </View>
          <FauxBrowserBar url={`thecrew.app/r/${token.slice(0, 6)}`} />
          <View style={[styles.center, { padding: 40, gap: 18 }]}>
            <Text style={[styles.eyebrowReceipt, { color: colors.stone }]}>RECEIPT · No. {token.slice(0, 6).toUpperCase()}</Text>
            <Text style={[styles.successGlyph, { color: colors.terracotta }]}>{option?.glyph ?? "◆"}</Text>
            <Text style={[styles.successTitle, { color: colors.paper }]}>
              {selectedStatus === "yes"
                ? "You're in."
                : selectedStatus === "proposed_other"
                  ? "Thanks for letting us know."
                  : "No worries."}
            </Text>
            <Text style={[styles.successText, { color: colors.stone }]}>
              {invitation.hostName ?? "Your friend"} will be notified.
            </Text>
            {selectedStatus === "proposed_other" && alternateProposal && (
              <View style={[styles.altReceipt, { borderColor: colors.ink2 }]}>
                <Eyebrow>YOUR SUGGESTION</Eyebrow>
                <View style={{ height: 6 }} />
                <Text style={[styles.altReceiptText, { color: colors.paper }]}>{alternateProposal}</Text>
              </View>
            )}
          </View>
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <View style={{ paddingTop: topPad }}>
          <StatusBar9to41 title="The Crew" />
        </View>
        <FauxBrowserBar url={`thecrew.app/r/${token.slice(0, 6)}`} />
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.letterHead}>
            <Text style={[styles.fromLine, { color: colors.stone }]}>FROM.</Text>
            <Text style={[styles.fromName, { color: colors.paper }]}>
              {invitation.hostName ?? "A friend"}
            </Text>
            <View style={{ height: 12 }} />
            <HairlineDivider />
          </View>

          {invitation.messageText ? (
            <View style={styles.bodyBlock}>
              <Text style={[styles.bodyText, { color: colors.paper }]}>{invitation.messageText}</Text>
            </View>
          ) : null}

          <View style={styles.detailsBlock}>
            <DottedDivider />
            <View style={{ height: 18 }} />
            <Eyebrow>WHERE</Eyebrow>
            <Text style={[styles.detailLine, { color: colors.paper }]}>
              {invitation.placeName ?? "Place TBD"}
            </Text>
            <View style={{ height: 14 }} />
            <Eyebrow>WHEN</Eyebrow>
            <Text style={[styles.detailLine, { color: colors.paper }]}>
              {formatDate(invitation.scheduledAt as string | undefined)}
              {invitation.durationMinutes
                ? ` · ${Math.round(invitation.durationMinutes / 60)}h`
                : ""}
            </Text>
            <View style={{ height: 18 }} />
            <DottedDivider />
          </View>

          <View style={styles.rsvpBlock}>
            <Eyebrow>YOUR RESPONSE</Eyebrow>
            <View style={{ height: 8 }} />
            <HairlineDivider />
            {RSVP_OPTIONS.map((opt) => {
              const selected = selectedStatus === opt.value;
              return (
                <React.Fragment key={opt.value}>
                  <TouchableOpacity
                    style={[
                      styles.rsvpRow,
                      selected
                        ? { borderLeftWidth: 3, borderLeftColor: colors.terracotta, paddingLeft: 11 }
                        : { paddingLeft: 0 },
                    ]}
                    onPress={() => setSelectedStatus(opt.value)}
                    activeOpacity={0.6}
                  >
                    <Text
                      style={[
                        styles.rsvpGlyph,
                        { color: selected ? colors.terracotta : colors.stone },
                      ]}
                    >
                      {opt.glyph}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.rsvpLabel,
                          { color: selected ? colors.terracotta : colors.paper },
                        ]}
                      >
                        {opt.label}
                      </Text>
                      <Text style={[styles.rsvpHint, { color: colors.stone }]}>{opt.hint}</Text>
                    </View>
                    {selected ? (
                      <Text style={[styles.checkText, { color: colors.terracotta }]}>✓</Text>
                    ) : null}
                  </TouchableOpacity>
                  <HairlineDivider />
                </React.Fragment>
              );
            })}
          </View>

          {selectedStatus === "proposed_other" && (
            <View style={styles.altInputBlock}>
              <Eyebrow>SUGGEST A TIME</Eyebrow>
              <View style={{ height: 6 }} />
              <TextInput
                value={alternateProposal}
                onChangeText={setAlternateProposal}
                style={[styles.altInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
                placeholder="Saturday afternoon, any Sunday…"
                placeholderTextColor={colors.stone}
                autoFocus
              />
            </View>
          )}

          <TouchableOpacity
            style={[
              styles.submitBtn,
              { borderColor: selectedStatus ? colors.terracotta : colors.ink2 },
            ]}
            onPress={handleSubmit}
            disabled={!selectedStatus || rsvpMutation.isPending}
          >
            {rsvpMutation.isPending ? (
              <ActivityIndicator color={colors.terracotta} />
            ) : (
              <Text
                style={[
                  styles.submitBtnText,
                  { color: selectedStatus ? colors.terracotta : colors.stone },
                ]}
              >
                SEND RESPONSE →
              </Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  errorText: { fontSize: 22, fontFamily: SERIF, textAlign: "center", marginBottom: 8 },
  errorSub: { fontSize: 13, fontFamily: SERIF, fontStyle: "italic", textAlign: "center", lineHeight: 19 },
  letterHead: { paddingHorizontal: 26, paddingTop: 24 },
  fromLine: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  fromName: { fontSize: 32, fontFamily: SERIF, letterSpacing: -0.5, marginTop: 4 },
  bodyBlock: { paddingHorizontal: 26, paddingTop: 22 },
  bodyText: { fontSize: 17, fontFamily: SERIF, lineHeight: 26, fontStyle: "italic" },
  detailsBlock: { paddingHorizontal: 26, paddingTop: 24 },
  detailLine: { fontSize: 17, fontFamily: SERIF, marginTop: 6, letterSpacing: -0.2 },
  rsvpBlock: { paddingHorizontal: 26, paddingTop: 26 },
  rsvpRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    gap: 14,
  },
  rsvpGlyph: { fontSize: 22, fontFamily: SERIF, width: 24 },
  rsvpLabel: { fontSize: 17, fontFamily: SERIF, letterSpacing: -0.2 },
  rsvpHint: { fontSize: 11, fontFamily: SERIF, fontStyle: "italic", marginTop: 2 },
  checkText: { fontSize: 18, fontFamily: SERIF },
  altInputBlock: { paddingHorizontal: 26, paddingTop: 18 },
  altInput: {
    fontSize: 15,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  submitBtn: {
    marginHorizontal: 26,
    marginTop: 28,
    paddingVertical: 16,
    borderWidth: 1,
    alignItems: "center",
  },
  submitBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  successGlyph: { fontSize: 80, fontFamily: SERIF, lineHeight: 90 },
  successTitle: { fontSize: 32, fontFamily: SERIF, textAlign: "center", letterSpacing: -0.4 },
  successText: { fontSize: 14, fontFamily: SERIF, textAlign: "center", fontStyle: "italic" },
  eyebrowReceipt: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.8 },
  altReceipt: { paddingHorizontal: 18, paddingVertical: 14, borderWidth: 1, alignSelf: "stretch" },
  altReceiptText: { fontSize: 16, fontFamily: SERIF, letterSpacing: -0.2 },
});
