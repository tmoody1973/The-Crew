import React, { useEffect } from "react";
import { View, Text, StyleSheet, Modal, TouchableOpacity, Platform } from "react-native";
import { useColors } from "@/hooks/useColors";
import { SERIF, INTER_MED, INTER_SB } from "@/constants/fonts";

interface Props {
  visible: boolean;
  recipient?: string;
  message?: string;
  onClose: () => void;
  onProceed?: () => void;
  autoProceedAfter?: number;
}

const IMESSAGE_BLUE = "#0a7cff";

export function IMessageHandoff({ visible, recipient, message, onClose, onProceed, autoProceedAfter = 1800 }: Props) {
  const colors = useColors();

  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => onProceed?.(), autoProceedAfter);
    return () => clearTimeout(t);
  }, [visible, autoProceedAfter, onProceed]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: "#0a0a0a" }]}>
          <View style={styles.statusBar}>
            <Text style={styles.statusTime}>9:41</Text>
            <Text style={styles.statusDots}>● ● ●</Text>
          </View>

          <View style={[styles.navBar, { borderBottomColor: "#1c1c1e" }]}>
            <TouchableOpacity onPress={onClose} hitSlop={12}>
              <Text style={[styles.navAction, { color: IMESSAGE_BLUE }]}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.navTitle}>New Message</Text>
            <TouchableOpacity onPress={onProceed} hitSlop={12}>
              <Text style={[styles.navAction, { color: IMESSAGE_BLUE, fontFamily: INTER_SB }]}>Send</Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.toRow, { borderBottomColor: "#1c1c1e" }]}>
            <Text style={styles.toLabel}>To:</Text>
            <View style={styles.recipientChip}>
              <Text style={styles.recipientChipText}>{recipient || "—"}</Text>
            </View>
          </View>

          <View style={styles.bubbleArea}>
            <View style={[styles.bubble, { backgroundColor: IMESSAGE_BLUE }]}>
              <Text style={styles.bubbleText}>{message || ""}</Text>
            </View>
            <Text style={styles.deliveredHint}>Handing off to iMessage…</Text>
          </View>

          <View style={[styles.composer, { borderTopColor: "#1c1c1e" }]}>
            <View style={styles.composerInput}>
              <Text style={styles.composerPlaceholder}>iMessage</Text>
            </View>
            <View style={[styles.sendDot, { backgroundColor: IMESSAGE_BLUE }]}>
              <Text style={styles.sendArrow}>↑</Text>
            </View>
          </View>

          <Text style={[styles.eyebrow, { color: colors.stone }]}>HANDED OFF · iMESSAGE</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    paddingTop: Platform.OS === "ios" ? 8 : 12,
    paddingBottom: 24,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    overflow: "hidden",
  },
  statusBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 6,
    paddingBottom: 8,
  },
  statusTime: { color: "#ffffff", fontSize: 13, fontFamily: INTER_SB },
  statusDots: { color: "#ffffff", fontSize: 8, letterSpacing: 2 },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  navAction: { fontSize: 16, fontFamily: INTER_MED },
  navTitle: { color: "#ffffff", fontSize: 16, fontFamily: INTER_SB },
  toRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toLabel: { color: "#8e8e93", fontSize: 14, fontFamily: INTER_MED },
  recipientChip: {
    backgroundColor: "#1c1c1e",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 11,
  },
  recipientChipText: { color: "#ffffff", fontSize: 14, fontFamily: INTER_MED },
  bubbleArea: { paddingHorizontal: 16, paddingVertical: 24, alignItems: "flex-end", gap: 8, minHeight: 160 },
  bubble: {
    maxWidth: "78%",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    borderBottomRightRadius: 4,
  },
  bubbleText: { color: "#ffffff", fontSize: 16, lineHeight: 21, fontFamily: SERIF },
  deliveredHint: { color: "#8e8e93", fontSize: 11, fontFamily: INTER_MED, marginTop: 2 },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerInput: {
    flex: 1,
    backgroundColor: "#1c1c1e",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  composerPlaceholder: { color: "#48484a", fontSize: 15, fontFamily: INTER_MED },
  sendDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  sendArrow: { color: "#ffffff", fontSize: 18, fontWeight: "700", marginTop: -1 },
  eyebrow: {
    textAlign: "center",
    fontSize: 9,
    fontFamily: INTER_SB,
    letterSpacing: 2,
    paddingTop: 12,
  },
});
