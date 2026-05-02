import React from "react";
import { View, Text, StyleSheet, Modal, TouchableOpacity, Pressable, Platform } from "react-native";
import { useColors } from "@/hooks/useColors";
import { SERIF, INTER_SB, INTER_MED } from "@/constants/fonts";
import { HairlineDivider } from "./HairlineDivider";
import { Eyebrow } from "./Eyebrow";

export type ChannelKey = "sms" | "whatsapp" | "email" | "gmail" | "copy";

export interface ChannelOption {
  key: ChannelKey;
  label: string;
  hint: string;
  glyph: string;
}

interface Props {
  visible: boolean;
  recipient?: string;
  options: ChannelOption[];
  onPick: (key: ChannelKey) => void;
  onClose: () => void;
}

export function ChannelPickerSheet({ visible, recipient, options, onPick, onClose }: Props) {
  const colors = useColors();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} testID="channel-picker-backdrop">
        <Pressable style={[styles.sheet, { backgroundColor: colors.ink, borderColor: colors.ink2 }]} onPress={() => {}}>
          <View style={styles.header}>
            <Eyebrow color={colors.stone}>SEND INVITE</Eyebrow>
            <Text style={[styles.title, { color: colors.paper }]} numberOfLines={1}>
              {recipient ?? "—"}
            </Text>
          </View>

          <HairlineDivider />

          <View style={styles.list}>
            {options.map((opt, idx) => (
              <React.Fragment key={opt.key}>
                <TouchableOpacity
                  style={styles.row}
                  onPress={() => onPick(opt.key)}
                  activeOpacity={0.65}
                  testID={`channel-pick-${opt.key}`}
                >
                  <View style={[styles.glyphWrap, { borderColor: colors.terracotta }]}>
                    <Text style={[styles.glyph, { color: colors.terracotta }]}>{opt.glyph}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowLabel, { color: colors.paper }]}>{opt.label}</Text>
                    <Text style={[styles.rowHint, { color: colors.stone }]}>{opt.hint}</Text>
                  </View>
                  <Text style={[styles.chevron, { color: colors.stone }]}>→</Text>
                </TouchableOpacity>
                {idx < options.length - 1 ? <HairlineDivider /> : null}
              </React.Fragment>
            ))}
          </View>

          <HairlineDivider />

          <TouchableOpacity
            style={styles.cancel}
            onPress={onClose}
            activeOpacity={0.65}
            testID="channel-pick-cancel"
          >
            <Text style={[styles.cancelText, { color: colors.stone }]}>CANCEL</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 22,
  },
  sheet: {
    width: "100%",
    maxWidth: 420,
    borderWidth: 1,
    ...Platform.select({
      web: { boxShadow: "0 14px 40px rgba(0,0,0,0.45)" },
      default: {},
    }),
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    gap: 6,
  },
  title: {
    fontSize: 22,
    fontFamily: SERIF,
    letterSpacing: -0.3,
  },
  list: {
    paddingVertical: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  glyphWrap: {
    width: 36,
    height: 36,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: { fontSize: 16, fontFamily: SERIF },
  rowLabel: { fontSize: 15, fontFamily: SERIF, letterSpacing: -0.2 },
  rowHint: { fontSize: 10, fontFamily: INTER_MED, letterSpacing: 1.2, marginTop: 3 },
  chevron: { fontSize: 18, fontFamily: SERIF },
  cancel: {
    paddingVertical: 14,
    alignItems: "center",
  },
  cancelText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
