import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Platform, Alert } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";

const MAX_SECONDS = 30;

export default function VoiceMemoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [hasRecording, setHasRecording] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const topPad = Platform.OS === "web" ? 32 : insets.top;

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const start = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setRecording(true);
    setSeconds(0);
    intervalRef.current = setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_SECONDS) {
          stop();
          return MAX_SECONDS;
        }
        return s + 1;
      });
    }, 1000);
  };

  const stop = async () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setRecording(false);
    setHasRecording(true);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const reset = () => {
    setHasRecording(false);
    setSeconds(0);
  };

  const save = () => {
    Alert.alert("Saved", `30-second memo attached to hang ${(id ?? "").slice(0, 6)}.`);
    router.back();
  };

  const ticks = Array.from({ length: MAX_SECONDS });

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <View style={{ paddingTop: topPad }}>
          <StatusBar9to41 title="Voice Memo" />
        </View>

        <View style={styles.closeRow}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
            <Text style={[styles.close, { color: colors.stone }]}>CANCEL</Text>
          </TouchableOpacity>
          <Text style={[styles.proMark, { color: colors.terracotta }]}>◆ PRO</Text>
        </View>

        <View style={styles.headerBlock}>
          <Eyebrow>RECAP DICTATION</Eyebrow>
          <View style={{ height: 8 }} />
          <Text style={[styles.title, { color: colors.paper }]}>Say it now.</Text>
          <View style={{ height: 6 }} />
          <Text style={[styles.lede, { color: colors.stone }]}>
            Thirty seconds, then we type it up. Best for the bit you don't want to forget.
          </Text>
        </View>

        <DottedDivider />

        <View style={styles.recordArea}>
          <Text
            style={[
              styles.timer,
              { color: recording ? colors.terracotta : hasRecording ? colors.paper : colors.stone },
            ]}
          >
            {String(seconds).padStart(2, "0")}.{String(MAX_SECONDS - seconds).padStart(2, "0")}
          </Text>
          <Text style={[styles.timerCaption, { color: colors.stone }]}>
            {recording ? "RECORDING…" : hasRecording ? "READY TO ATTACH" : "PRESS TO BEGIN"}
          </Text>

          <View style={styles.waveform}>
            {ticks.map((_, i) => {
              const active = i < seconds;
              const tall = (i % 5 === 0 || i % 7 === 0) && active;
              return (
                <View
                  key={i}
                  style={[
                    styles.tick,
                    {
                      height: tall ? 22 : active ? 12 : 6,
                      backgroundColor: active ? colors.terracotta : colors.ink2,
                    },
                  ]}
                />
              );
            })}
          </View>

          {!hasRecording ? (
            <TouchableOpacity
              style={[
                styles.recordBtn,
                { borderColor: colors.terracotta, backgroundColor: recording ? colors.terracotta : "transparent" },
              ]}
              onPress={recording ? stop : start}
            >
              <Text
                style={[
                  styles.recordGlyph,
                  { color: recording ? colors.ink : colors.terracotta },
                ]}
              >
                {recording ? "■" : "●"}
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[styles.smallBtn, { borderColor: colors.stone }]}
                onPress={reset}
              >
                <Text style={[styles.smallBtnText, { color: colors.stone }]}>RE-RECORD</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallBtn, { borderColor: colors.terracotta }]}
                onPress={save}
              >
                <Text style={[styles.smallBtnText, { color: colors.terracotta }]}>ATTACH →</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <HairlineDivider />
        <Text style={[styles.note, { color: colors.ink3 }]}>
          Pro feature · audio recording stub for the demo build.
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  closeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 22,
    paddingTop: 12,
  },
  close: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  proMark: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  headerBlock: { paddingHorizontal: 26, paddingVertical: 22 },
  title: { fontSize: 38, fontFamily: SERIF, letterSpacing: -0.6 },
  lede: { fontSize: 14, fontFamily: SERIF_ITALIC, lineHeight: 21, marginTop: 8 },
  recordArea: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 26, gap: 22 },
  timer: { fontSize: 64, fontFamily: SERIF, letterSpacing: -1.5 },
  timerCaption: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.8 },
  waveform: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    height: 28,
  },
  tick: { width: 3, borderRadius: 1 },
  recordBtn: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  recordGlyph: { fontSize: 36, fontFamily: SERIF, lineHeight: 36 },
  actionRow: { flexDirection: "row", gap: 14 },
  smallBtn: { paddingHorizontal: 22, paddingVertical: 12, borderWidth: 1 },
  smallBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  note: { fontSize: 11, fontFamily: SERIF_ITALIC, textAlign: "center", padding: 14 },
});
