import React from "react";
import { View, Text, TextInput, StyleSheet, TouchableOpacity } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";

export interface InviteCardData {
  invitationId: number;
  contactId: number;
  contactName: string;
  messageText: string;
  rsvpToken?: string;
  tier?: string;
  phone?: string | null;
  channel?: string;
}

interface InviteCardProps {
  invite: InviteCardData;
  onMessageChange?: (invitationId: number, text: string) => void;
  onSend?: (invite: InviteCardData) => void;
  isSent?: boolean;
  isEditing?: boolean;
}

const TIER_LABELS: Record<string, string> = {
  inner_5: "Inner 5",
  sympathy_15: "Sympathy 15",
  affinity_50: "Affinity 50",
  unranked: "Unranked",
};

export function InviteCard({ invite, onMessageChange, onSend, isSent, isEditing = false }: InviteCardProps) {
  const colors = useColors();

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: isSent ? colors.driftOk : colors.border }]}>
      <View style={styles.header}>
        <View>
          <Text style={[styles.name, { color: colors.foreground }]}>{invite.contactName}</Text>
          {invite.tier && (
            <Text style={[styles.tier, { color: colors.mutedForeground }]}>
              {TIER_LABELS[invite.tier] ?? invite.tier}
            </Text>
          )}
        </View>
        {isSent ? (
          <View style={[styles.sentBadge, { backgroundColor: colors.driftOk + "22" }]}>
            <Feather name="check" size={12} color={colors.driftOk} />
            <Text style={[styles.sentText, { color: colors.driftOk }]}>Sent</Text>
          </View>
        ) : null}
      </View>

      {isEditing && onMessageChange ? (
        <TextInput
          value={invite.messageText}
          onChangeText={(t) => onMessageChange(invite.invitationId, t)}
          multiline
          style={[
            styles.messageInput,
            {
              color: colors.foreground,
              backgroundColor: colors.secondary,
              borderColor: colors.border,
            },
          ]}
          placeholderTextColor={colors.mutedForeground}
          placeholder="Invite message..."
        />
      ) : (
        <Text style={[styles.message, { color: colors.foreground }]}>{invite.messageText}</Text>
      )}

      {onSend && !isSent && (
        <TouchableOpacity
          style={[styles.sendBtn, { backgroundColor: colors.primary }]}
          onPress={() => onSend(invite)}
          activeOpacity={0.8}
        >
          <Feather name="send" size={14} color="#fff" />
          <Text style={styles.sendText}>Send</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  name: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  tier: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 2,
  },
  sentBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  sentText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  message: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    lineHeight: 21,
  },
  messageInput: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    lineHeight: 21,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 80,
    textAlignVertical: "top",
  },
  sendBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  sendText: {
    color: "#fff",
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
});
