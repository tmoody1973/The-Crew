import React, { useState } from "react";
import {
  View,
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

import { HairlineDivider } from "@/components/HairlineDivider";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { SERIF_REGULAR } from "@/constants/typography";
import { useColors } from "@/hooks/useColors";
import { getInvitationByToken, submitRsvp } from "@workspace/api-client-react";
import type { RsvpBody } from "@workspace/api-client-react";

type RsvpStatus = "yes" | "no" | "maybe" | "proposed_other";

const RSVP_OPTIONS: Array<{ value: RsvpStatus; label: string; sub: string }> = [
  { value: "yes", label: "i'm in.", sub: "count me in" },
  { value: "maybe", label: "maybe.", sub: "i'll try" },
  { value: "proposed_other", label: "different time?", sub: "suggest alternate" },
  { value: "no", label: "can't make it.", sub: "sorry" },
];

export default function RSVPScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [selectedStatus, setSelectedStatus] = useState<RsvpStatus | null>(null);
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
    if (!d) return "time tbd";
    return new Date(d)
      .toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
      .toLowerCase();
  };

  const topPad = Platform.OS === "web" ? 8 : insets.top;

  if (isLoading) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink, paddingTop: topPad }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  if (!invitation) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink, paddingTop: topPad }]}>
        <PT preset="serifTitle" align="center">
          invitation not found.
        </PT>
        <PT preset="serifItalic" color={colors.stone} align="center" style={{ marginTop: 8 }}>
          this link may have expired or been revoked.
        </PT>
      </View>
    );
  }

  if (submitted) {
    const option = RSVP_OPTIONS.find((o) => o.value === selectedStatus);
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}>
          <StatusBarRow />
          <View style={[styles.center, { flex: 1, paddingHorizontal: 28 }]}>
            <PT preset="eyebrow" color={colors.stone}>
              Sent
            </PT>
            <PT preset="serifDisplay" align="center" style={styles.successTitle}>
              {selectedStatus === "yes"
                ? "you're in."
                : selectedStatus === "maybe"
                  ? "got it."
                  : selectedStatus === "proposed_other"
                    ? "noted."
                    : "no worries."}
            </PT>
            <PT preset="serifItalic" color={colors.stone} align="center" style={{ marginTop: 12 }}>
              {invitation.hostName ?? "your friend"} will be notified.
            </PT>
            {selectedStatus === "proposed_other" && alternateProposal && (
              <View style={styles.altCard}>
                <PT preset="eyebrow" color={colors.stone}>
                  Your suggestion
                </PT>
                <PT preset="serifBody" style={{ marginTop: 6, fontSize: 17 }}>
                  {alternateProposal}
                </PT>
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
      <View style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}>
        <StatusBarRow />

        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 110 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Hero */}
          <View style={styles.hero}>
            <PT preset="eyebrow" color={colors.stone}>
              From {invitation.hostName ?? "a friend"}
            </PT>
            <PT preset="serifDisplay" style={styles.heroTitle}>
              you're invited.
            </PT>
          </View>

          {/* Message */}
          {invitation.messageText && (
            <View style={styles.messageBlock}>
              <PT preset="serifBody" style={{ fontSize: 17, lineHeight: 25 }}>
                {invitation.messageText}
              </PT>
            </View>
          )}

          <HairlineDivider />

          {/* Details */}
          <View style={styles.section}>
            <PT preset="eyebrow" color={colors.stone}>
              Where & when
            </PT>
            {invitation.placeName && (
              <PT preset="serifTitle" style={{ fontSize: 24, marginTop: 6 }}>
                {invitation.placeName.toLowerCase()}.
              </PT>
            )}
            <PT preset="meta" color={colors.stone} style={{ marginTop: 4 }}>
              {formatDate(invitation.scheduledAt as string | undefined).toUpperCase()}
              {invitation.durationMinutes
                ? `  ·  ${Math.round(invitation.durationMinutes / 60)}H`
                : ""}
            </PT>
          </View>

          <HairlineDivider />

          {/* RSVP options */}
          <View style={styles.section}>
            <PT preset="eyebrow" color={colors.stone}>
              Your response
            </PT>
          </View>
          {RSVP_OPTIONS.map((option, idx) => {
            const selected = selectedStatus === option.value;
            return (
              <View key={option.value}>
                <TouchableOpacity
                  onPress={() => setSelectedStatus(option.value)}
                  style={styles.optionRow}
                  activeOpacity={0.65}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <PT preset="serifBody" style={{ fontSize: 20 }} color={selected ? colors.paper : colors.stone}>
                      {option.label}
                    </PT>
                    <PT preset="meta" color={colors.stone}>
                      {option.sub}
                    </PT>
                  </View>
                  <PT preset="cta" color={selected ? colors.terracotta : colors.stone}>
                    {selected ? "✓" : ""}
                  </PT>
                </TouchableOpacity>
                {idx < RSVP_OPTIONS.length - 1 && <HairlineDivider soft />}
              </View>
            );
          })}

          {selectedStatus === "proposed_other" && (
            <View style={styles.altSection}>
              <PT preset="eyebrow" color={colors.stone}>
                Suggest a time
              </PT>
              <TextInput
                value={alternateProposal}
                onChangeText={setAlternateProposal}
                style={[styles.altInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
                placeholder="e.g., saturday afternoon, any sunday"
                placeholderTextColor={colors.stone}
                autoFocus
              />
            </View>
          )}
        </ScrollView>

        <View style={[styles.bottomBar, { borderTopColor: colors.ink2, paddingBottom: insets.bottom + 12 }]}>
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={!selectedStatus || rsvpMutation.isPending}
            style={styles.bottomCta}
          >
            {rsvpMutation.isPending ? (
              <ActivityIndicator color={colors.terracotta} />
            ) : (
              <PT preset="cta" color={selectedStatus ? colors.terracotta : colors.stone}>
                send response  →
              </PT>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center", gap: 12, padding: 32 },
  hero: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 18, gap: 6 },
  heroTitle: { fontSize: 32, lineHeight: 36, marginVertical: 4 },
  messageBlock: { paddingHorizontal: 20, paddingBottom: 20 },
  section: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 8 },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 12,
  },
  altSection: { paddingHorizontal: 20, paddingTop: 18, gap: 6 },
  altInput: {
    fontSize: 17,
    fontFamily: SERIF_REGULAR,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  successTitle: { fontSize: 32, marginTop: 8 },
  altCard: { marginTop: 24, alignSelf: "stretch", paddingHorizontal: 20 },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bottomCta: { paddingVertical: 18, alignItems: "center" },
});
