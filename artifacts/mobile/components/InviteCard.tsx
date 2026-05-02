import React from "react";
import { View, TextInput, StyleSheet, TouchableOpacity } from "react-native";

import { HairlineDivider } from "@/components/HairlineDivider";
import { MonogramTile } from "@/components/MonogramTile";
import { PT } from "@/components/PT";
import { SERIF_REGULAR } from "@/constants/typography";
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
  onEditToggle?: (invitationId: number) => void;
  isSent?: boolean;
  isEditing?: boolean;
}

const TIER_LABELS: Record<string, string> = {
  inner_5: "Inner 5",
  sympathy_15: "Sympathy 15",
  affinity_50: "Affinity 50",
  unranked: "Unranked",
};

/**
 * Print-style personalized invite card — monogram + name header, the
 * Claude-drafted message in Georgia paper inside a hairline box, with an
 * inline EDIT link in terracotta. SEND tag becomes a small SENT meta line
 * once dispatched.
 */
export function InviteCard({
  invite,
  onMessageChange,
  onSend,
  onEditToggle,
  isSent,
  isEditing = false,
}: InviteCardProps) {
  const colors = useColors();

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <MonogramTile name={invite.contactName} />
        <View style={styles.nameCol}>
          <PT preset="serifBody" style={styles.name}>
            {invite.contactName.toLowerCase()}
          </PT>
          {invite.tier && (
            <PT preset="meta" color={colors.stone}>
              {TIER_LABELS[invite.tier] ?? invite.tier}
            </PT>
          )}
        </View>
        {isSent && (
          <PT preset="tag" color={colors.terracotta}>
            Sent
          </PT>
        )}
      </View>

      <View style={[styles.messageBox, { borderColor: colors.ink2 }]}>
        {isEditing && onMessageChange ? (
          <TextInput
            value={invite.messageText}
            onChangeText={(t) => onMessageChange(invite.invitationId, t)}
            multiline
            style={[styles.messageInput, { color: colors.paper }]}
            placeholderTextColor={colors.stone}
            placeholder="Invite message..."
          />
        ) : (
          <PT preset="serifBody" style={styles.message}>
            {invite.messageText}
          </PT>
        )}

        {(onSend || onEditToggle) && (
          <View style={styles.actionRow}>
            {onEditToggle && (
              <TouchableOpacity onPress={() => onEditToggle(invite.invitationId)}>
                <PT preset="cta" color={colors.terracotta}>
                  {isEditing ? "Save" : "Edit"}
                </PT>
              </TouchableOpacity>
            )}
            {onSend && !isSent && (
              <TouchableOpacity onPress={() => onSend(invite)}>
                <PT preset="cta" color={colors.terracotta}>
                  Send  →
                </PT>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      <HairlineDivider style={{ marginTop: 12 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  nameCol: { flex: 1, gap: 2 },
  name: { fontSize: 18 },
  messageBox: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 12,
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
  },
  messageInput: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: SERIF_REGULAR,
    minHeight: 80,
    textAlignVertical: "top",
    padding: 0,
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 18,
    paddingTop: 4,
  },
});
