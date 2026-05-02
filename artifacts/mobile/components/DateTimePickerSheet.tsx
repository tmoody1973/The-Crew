import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, Modal, TouchableOpacity, Pressable, Platform, ScrollView } from "react-native";
import { useColors } from "@/hooks/useColors";
import { SERIF, SERIF_ITALIC, INTER_SB, INTER_MED } from "@/constants/fonts";
import { HairlineDivider } from "./HairlineDivider";
import { Eyebrow } from "./Eyebrow";

interface Props {
  visible: boolean;
  initialDate: Date;
  hint?: string;
  recipient?: string;
  isPending?: boolean;
  onConfirm: (iso: string) => void;
  onClose: () => void;
}

const HOUR_OPTIONS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const MINUTE_OPTIONS = [0, 15, 30, 45];

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function formatHourLabel(h: number): string {
  if (h === 0) return "12a";
  if (h === 12) return "12p";
  if (h > 12) return `${h - 12}p`;
  return `${h}a`;
}

export function DateTimePickerSheet({
  visible,
  initialDate,
  hint,
  recipient,
  isPending,
  onConfirm,
  onClose,
}: Props) {
  const colors = useColors();
  const [draft, setDraft] = useState<Date>(initialDate);

  useEffect(() => {
    if (visible) setDraft(initialDate);
  }, [visible, initialDate]);

  const dateStr = useMemo(
    () =>
      draft.toLocaleDateString("en-US", {
        weekday: "long",
        month: "short",
        day: "numeric",
      }),
    [draft],
  );
  const timeStr = useMemo(
    () =>
      draft.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
      }),
    [draft],
  );

  const shiftDay = (offset: number) => {
    setDraft((cur) => addDays(cur, offset));
  };

  const setQuickDay = (offset: number) => {
    setDraft((cur) => {
      const base = startOfDay(new Date());
      base.setDate(base.getDate() + offset);
      base.setHours(cur.getHours(), cur.getMinutes(), 0, 0);
      return base;
    });
  };

  const setHour = (h: number) => {
    setDraft((cur) => {
      const x = new Date(cur);
      x.setHours(h);
      return x;
    });
  };

  const setMinute = (m: number) => {
    setDraft((cur) => {
      const x = new Date(cur);
      x.setMinutes(m);
      return x;
    });
  };

  const isHourActive = (h: number) => draft.getHours() === h;
  const isMinuteActive = (m: number) => draft.getMinutes() === m;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} testID="datetime-picker-backdrop">
        <Pressable
          style={[styles.sheet, { backgroundColor: colors.ink, borderColor: colors.ink2 }]}
          onPress={() => {}}
        >
          <View style={styles.header}>
            <Eyebrow color={colors.stone}>SET A NEW TIME</Eyebrow>
            {recipient ? (
              <Text style={[styles.title, { color: colors.paper }]} numberOfLines={1}>
                {recipient} suggested
              </Text>
            ) : null}
            {hint ? (
              <Text style={[styles.hint, { color: colors.stone }]} numberOfLines={2}>
                "{hint}"
              </Text>
            ) : null}
          </View>

          <HairlineDivider />

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            <Eyebrow>DATE</Eyebrow>
            <View style={styles.dateRow}>
              <TouchableOpacity
                onPress={() => shiftDay(-1)}
                style={[styles.stepBtn, { borderColor: colors.ink2 }]}
                testID="datetime-day-prev"
              >
                <Text style={[styles.stepText, { color: colors.paper }]}>‹</Text>
              </TouchableOpacity>
              <Text style={[styles.dateValue, { color: colors.paper }]} testID="datetime-date-display">
                {dateStr}
              </Text>
              <TouchableOpacity
                onPress={() => shiftDay(1)}
                style={[styles.stepBtn, { borderColor: colors.ink2 }]}
                testID="datetime-day-next"
              >
                <Text style={[styles.stepText, { color: colors.paper }]}>›</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.quickRow}>
              {[
                { label: "Today", offset: 0 },
                { label: "Tomorrow", offset: 1 },
                { label: "+1 wk", offset: 7 },
              ].map((opt) => (
                <TouchableOpacity
                  key={opt.label}
                  onPress={() => setQuickDay(opt.offset)}
                  style={[styles.pill, { borderColor: colors.ink2 }]}
                  testID={`datetime-quick-${opt.offset}`}
                >
                  <Text style={[styles.pillText, { color: colors.paper }]}>{opt.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={{ height: 18 }} />
            <Eyebrow>TIME</Eyebrow>
            <Text style={[styles.timeValue, { color: colors.terracotta }]} testID="datetime-time-display">
              {timeStr}
            </Text>

            <View style={{ height: 8 }} />
            <Eyebrow color={colors.stone}>HOUR</Eyebrow>
            <View style={styles.pillWrap}>
              {HOUR_OPTIONS.map((h) => {
                const active = isHourActive(h);
                return (
                  <TouchableOpacity
                    key={h}
                    onPress={() => setHour(h)}
                    style={[
                      styles.smallPill,
                      { borderColor: active ? colors.terracotta : colors.ink2 },
                    ]}
                    testID={`datetime-hour-${h}`}
                  >
                    <Text
                      style={[
                        styles.smallPillText,
                        { color: active ? colors.terracotta : colors.paper },
                      ]}
                    >
                      {formatHourLabel(h)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={{ height: 12 }} />
            <Eyebrow color={colors.stone}>MINUTE</Eyebrow>
            <View style={styles.pillWrap}>
              {MINUTE_OPTIONS.map((m) => {
                const active = isMinuteActive(m);
                return (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setMinute(m)}
                    style={[
                      styles.smallPill,
                      { borderColor: active ? colors.terracotta : colors.ink2 },
                    ]}
                    testID={`datetime-minute-${m}`}
                  >
                    <Text
                      style={[
                        styles.smallPillText,
                        { color: active ? colors.terracotta : colors.paper },
                      ]}
                    >
                      :{String(m).padStart(2, "0")}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          <HairlineDivider />

          <View style={styles.footer}>
            <TouchableOpacity onPress={onClose} style={styles.cancelBtn} testID="datetime-cancel">
              <Text style={[styles.cancelText, { color: colors.stone }]}>CANCEL</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onConfirm(draft.toISOString())}
              style={[styles.confirmBtn, { borderColor: colors.terracotta }]}
              disabled={isPending}
              testID="datetime-confirm"
            >
              <Text style={[styles.confirmText, { color: colors.terracotta }]}>
                {isPending ? "SAVING…" : "CONFIRM →"}
              </Text>
            </TouchableOpacity>
          </View>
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
    maxHeight: "90%",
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
  hint: {
    fontSize: 13,
    fontFamily: SERIF_ITALIC,
    lineHeight: 18,
    marginTop: 2,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    paddingHorizontal: 18,
    paddingVertical: 18,
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 8,
  },
  stepBtn: {
    width: 38,
    height: 38,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stepText: {
    fontSize: 22,
    fontFamily: SERIF,
    lineHeight: 24,
  },
  dateValue: {
    flex: 1,
    fontSize: 19,
    fontFamily: SERIF,
    letterSpacing: -0.3,
    textAlign: "center",
  },
  quickRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
  },
  pillText: {
    fontSize: 11,
    fontFamily: INTER_SB,
    letterSpacing: 1.4,
  },
  timeValue: {
    fontSize: 28,
    fontFamily: SERIF,
    letterSpacing: -0.3,
    marginTop: 6,
    marginBottom: 4,
  },
  pillWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 6,
  },
  smallPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    minWidth: 44,
    alignItems: "center",
  },
  smallPillText: {
    fontSize: 12,
    fontFamily: INTER_MED,
    letterSpacing: 0.8,
  },
  footer: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: {
    fontSize: 11,
    fontFamily: INTER_SB,
    letterSpacing: 1.6,
  },
  confirmBtn: {
    flex: 2,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    borderLeftWidth: 1,
  },
  confirmText: {
    fontSize: 11,
    fontFamily: INTER_SB,
    letterSpacing: 1.6,
  },
});
