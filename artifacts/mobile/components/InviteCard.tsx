import React from "react";
import { View, Text, TextInput, StyleSheet, TouchableOpacity } from "react-native";
import { useColors } from "@/hooks/useColors";
import { MonogramTile } from "./MonogramTile";
import { HairlineDivider } from "./HairlineDivider";
import { SERIF, SERIF_ITALIC, INTER_SB, INTER_MED } from "@/constants/fonts";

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

export function InviteCard({ invite, onMessageChange, onSend, isSent, isEditing = false }: InviteCardProps) {
  const colors = useColors();

  return (
    <View style={[styles.card, { borderColor: colors.ink2 }]}>
      <View style={styles.header}>
        <MonogramTile name={invite.contactName} size={32} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.eyebrow, { color: colors.stone }]}>TO.</Text>
          <Text style={[styles.name, { color: colors.paper }]}>{invite.contactName}</Text>
        </View>
        {isSent ? (
          <Text style={[styles.sentMark, { color: colors.terracotta }]}>◆ SENT</Text>
        ) : (
          <Text style={[styles.sentMark, { color: colors.stone }]}>◇ DRAFT</Text>
        )}
      </View>

      <HairlineDivider />

      {isEditing && onMessageChange ? (
        <TextInput
          value={invite.messageText}
          onChangeText={(t) => onMessageChange(invite.invitationId, t)}
          multiline
          style={[
            styles.messageInput,
            {
              color: colors.paper,
              borderColor: colors.ink2,
            },
          ]}
          placeholderTextColor={colors.stone}
          placeholder="Invite message..."
        />
      ) : (
        <Text style={[styles.message, { color: colors.paper }]}>{invite.messageText}</Text>
      )}

      {onSend && !isSent && (
        <TouchableOpacity
          style={[styles.sendBtn, { borderColor: colors.terracotta }]}
          onPress={() => onSend(invite)}
          activeOpacity={0.7}
        >
          <Text style={[styles.sendText, { color: colors.terracotta }]}>SEND →</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: 18,
    paddingHorizontal: 18,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  eyebrow: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1.6, marginBottom: 2 },
  name: { fontSize: 18, fontFamily: SERIF, letterSpacing: -0.2 },
  sentMark: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  message: { fontSize: 14, fontFamily: SERIF, lineHeight: 21 },
  messageInput: {
    fontSize: 14,
    fontFamily: SERIF,
    lineHeight: 21,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 80,
    textAlignVertical: "top",
  },
  sendBtn: {
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
  },
  sendText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
