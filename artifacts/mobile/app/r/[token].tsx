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
import { Feather } from "@expo/vector-icons";
import { useQuery, useMutation } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { getInvitationByToken, submitRsvp } from "@workspace/api-client-react";
import type { RsvpBody } from "@workspace/api-client-react";

const RSVP_OPTIONS: Array<{ value: "yes" | "no" | "maybe" | "proposed_other"; label: string; icon: string; description: string }> = [
  { value: "yes", label: "I'm in!", icon: "check-circle", description: "Count me in" },
  { value: "maybe", label: "Maybe", icon: "help-circle", description: "I'll try" },
  { value: "no", label: "Can't make it", icon: "x-circle", description: "Sorry" },
  { value: "proposed_other", label: "Different time?", icon: "clock", description: "Suggest alternate" },
];

export default function RSVPScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [selectedStatus, setSelectedStatus] = useState<"yes" | "no" | "maybe" | "proposed_other" | null>(null);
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

  if (isLoading) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!invitation) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.background }]}>
        <Feather name="alert-circle" size={40} color={colors.mutedForeground} />
        <Text style={[styles.errorText, { color: colors.foreground }]}>Invitation not found</Text>
        <Text style={[styles.errorSub, { color: colors.mutedForeground }]}>
          This link may have expired or been revoked.
        </Text>
      </View>
    );
  }

  if (submitted) {
    const option = RSVP_OPTIONS.find((o) => o.value === selectedStatus);
    return (
      <>
        <Stack.Screen options={{ title: "RSVP", headerStyle: { backgroundColor: colors.background }, headerTintColor: colors.foreground }} />
        <View style={[styles.container, styles.center, { backgroundColor: colors.background }]}>
          <View style={[styles.successIcon, { backgroundColor: colors.primary + "22" }]}>
            <Feather name="check" size={40} color={colors.primary} />
          </View>
          <Text style={[styles.successTitle, { color: colors.foreground }]}>
            {selectedStatus === "yes" ? "You're in!" : selectedStatus === "maybe" ? "Got it!" : selectedStatus === "proposed_other" ? "Thanks for letting us know!" : "No worries!"}
          </Text>
          <Text style={[styles.successText, { color: colors.mutedForeground }]}>
            {invitation.hostName ?? "Your friend"} will be notified.
          </Text>
          {selectedStatus === "proposed_other" && alternateProposal && (
            <View style={[styles.alternateCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.alternateLabel, { color: colors.mutedForeground }]}>YOUR SUGGESTION</Text>
              <Text style={[styles.alternateText, { color: colors.foreground }]}>{alternateProposal}</Text>
            </View>
          )}
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: "You're invited!", headerStyle: { backgroundColor: colors.background }, headerTintColor: colors.foreground }} />
      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Invitation message */}
        <View style={[styles.messageCard, { backgroundColor: colors.card, borderColor: colors.primary }]}>
          <View style={styles.messageHeader}>
            <Text style={[styles.messageFrom, { color: colors.mutedForeground }]}>
              From {invitation.hostName ?? "A friend"}
            </Text>
          </View>
          {invitation.messageText ? (
            <Text style={[styles.messageText, { color: colors.foreground }]}>{invitation.messageText}</Text>
          ) : null}
        </View>

        {/* Hang details */}
        <View style={[styles.detailsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {invitation.placeName ? (
            <View style={styles.detailRow}>
              <Feather name="map-pin" size={14} color={colors.mutedForeground} />
              <Text style={[styles.detailText, { color: colors.foreground }]}>{invitation.placeName}</Text>
            </View>
          ) : null}
          <View style={styles.detailRow}>
            <Feather name="calendar" size={14} color={colors.mutedForeground} />
            <Text style={[styles.detailText, { color: colors.foreground }]}>
              {formatDate(invitation.scheduledAt as string | undefined)}
            </Text>
          </View>
          {invitation.durationMinutes ? (
            <View style={styles.detailRow}>
              <Feather name="clock" size={14} color={colors.mutedForeground} />
              <Text style={[styles.detailText, { color: colors.foreground }]}>
                About {Math.round(invitation.durationMinutes / 60)} hour{invitation.durationMinutes > 60 ? "s" : ""}
              </Text>
            </View>
          ) : null}
        </View>

        {/* RSVP options */}
        <View style={styles.rsvpSection}>
          <Text style={[styles.rsvpTitle, { color: colors.mutedForeground }]}>YOUR RESPONSE</Text>
          {RSVP_OPTIONS.map((option) => {
            const selected = selectedStatus === option.value;
            return (
              <TouchableOpacity
                key={option.value}
                onPress={() => setSelectedStatus(option.value)}
                style={[
                  styles.rsvpOption,
                  {
                    backgroundColor: selected ? colors.primary + "15" : colors.card,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}
              >
                <Feather
                  name={option.icon as "check-circle" | "x-circle" | "help-circle" | "clock"}
                  size={20}
                  color={selected ? colors.primary : colors.mutedForeground}
                />
                <View style={styles.rsvpOptionText}>
                  <Text style={[styles.rsvpOptionLabel, { color: colors.foreground }]}>{option.label}</Text>
                  <Text style={[styles.rsvpOptionDesc, { color: colors.mutedForeground }]}>{option.description}</Text>
                </View>
                {selected && <Feather name="check" size={16} color={colors.primary} />}
              </TouchableOpacity>
            );
          })}
        </View>

        {selectedStatus === "proposed_other" && (
          <View style={styles.alternateSection}>
            <Text style={[styles.rsvpTitle, { color: colors.mutedForeground }]}>SUGGEST A TIME</Text>
            <TextInput
              value={alternateProposal}
              onChangeText={setAlternateProposal}
              style={[styles.alternateInput, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
              placeholder="e.g., Saturday afternoon, any Sunday"
              placeholderTextColor={colors.mutedForeground}
              autoFocus
            />
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.submitBtn,
            { backgroundColor: selectedStatus ? colors.primary : colors.secondary },
          ]}
          onPress={handleSubmit}
          disabled={!selectedStatus || rsvpMutation.isPending}
        >
          {rsvpMutation.isPending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={[styles.submitBtnText, { color: selectedStatus ? "#fff" : colors.mutedForeground }]}>
              Send Response
            </Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center", gap: 16, padding: 40 },
  errorText: { fontSize: 18, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  errorSub: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
  messageCard: {
    margin: 20,
    padding: 18,
    borderRadius: 14,
    borderWidth: 2,
    gap: 10,
  },
  messageHeader: { flexDirection: "row", justifyContent: "space-between" },
  messageFrom: { fontSize: 12, fontFamily: "Inter_500Medium", textTransform: "uppercase", letterSpacing: 0.5 },
  messageText: { fontSize: 15, fontFamily: "Inter_400Regular", lineHeight: 23 },
  detailsCard: {
    marginHorizontal: 20,
    marginBottom: 20,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  detailText: { fontSize: 14, fontFamily: "Inter_400Regular", flex: 1 },
  rsvpSection: { paddingHorizontal: 20, gap: 10 },
  rsvpTitle: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1, marginBottom: 2 },
  rsvpOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  rsvpOptionText: { flex: 1 },
  rsvpOptionLabel: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  rsvpOptionDesc: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  alternateSection: { paddingHorizontal: 20, marginTop: 16, gap: 8 },
  alternateInput: {
    padding: 13,
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  submitBtn: {
    marginHorizontal: 20,
    marginTop: 24,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
  },
  submitBtnText: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  successIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  successTitle: { fontSize: 24, fontFamily: "Inter_700Bold", textAlign: "center" },
  successText: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center" },
  alternateCard: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    gap: 6,
    alignSelf: "stretch",
  },
  alternateLabel: { fontSize: 10, fontFamily: "Inter_600SemiBold", letterSpacing: 1 },
  alternateText: { fontSize: 14, fontFamily: "Inter_400Regular" },
});
