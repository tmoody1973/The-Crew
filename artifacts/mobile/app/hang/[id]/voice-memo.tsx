import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Alert,
  ActivityIndicator,
  Linking,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import {
  useAudioRecorder,
  useAudioRecorderState,
  RecordingPresets,
  setAudioModeAsync,
  requestRecordingPermissionsAsync,
  useAudioPlayer,
} from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import {
  requestUploadUrl,
  attachHangVoiceMemo,
} from "@workspace/api-client-react";

const MAX_SECONDS = 30;

export default function VoiceMemoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const topPad = Platform.OS === "web" ? 32 : insets.top;

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);

  const [seconds, setSeconds] = useState(0);
  const [recordedUri, setRecordedUri] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopRequestedRef = useRef(false);

  // Keep a single player instance, swap source by re-creating with hook source
  const player = useAudioPlayer(recordedUri ? { uri: recordedUri } : null);

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const stop = async () => {
    if (stopRequestedRef.current) return;
    stopRequestedRef.current = true;
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    try {
      await recorder.stop();
    } catch (err) {
      console.warn("Failed to stop recorder", err);
    }
    const uri = recorder.uri;
    if (uri) {
      setRecordedUri(uri);
    }
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const start = async () => {
    if (Platform.OS === "web") {
      Alert.alert(
        "Not available on web",
        "Open The Crew on iOS or Android to record a voice memo.",
      );
      return;
    }
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        if (perm.canAskAgain === false) {
          Alert.alert(
            "Microphone access needed",
            "Enable microphone access for The Crew in Settings.",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Open Settings", onPress: () => Linking.openSettings() },
            ],
          );
        } else {
          Alert.alert(
            "Microphone access needed",
            "Allow microphone access to record a memo.",
          );
        }
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      stopRequestedRef.current = false;
      recorder.record();
      setSeconds(0);
      setRecordedUri(null);
      intervalRef.current = setInterval(() => {
        setSeconds((s) => {
          const next = s + 1;
          if (next >= MAX_SECONDS) {
            stop();
            return MAX_SECONDS;
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      console.error("Failed to start recording", err);
      Alert.alert("Recording failed", "Could not start recording. Try again.");
    }
  };

  const reset = async () => {
    setRecordedUri(null);
    setSeconds(0);
    stopRequestedRef.current = false;
  };

  const attachMutation = useMutation({
    mutationFn: async (uri: string) => {
      // 1. File metadata
      const info = await FileSystem.getInfoAsync(uri);
      const size = info.exists && "size" in info ? (info.size as number) : 0;
      const filename = uri.split("/").pop() ?? `memo-${Date.now()}.m4a`;
      const contentType = filename.endsWith(".m4a")
        ? "audio/m4a"
        : "audio/mp4";

      // 2. Get presigned upload URL from our API
      const presigned = await requestUploadUrl({
        name: filename,
        size,
        contentType,
      });

      // 3. PUT the file binary directly to GCS
      const uploadResult = await FileSystem.uploadAsync(
        presigned.uploadURL,
        uri,
        {
          httpMethod: "PUT",
          uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
          headers: { "Content-Type": contentType },
        },
      );
      if (uploadResult.status >= 400) {
        throw new Error(`Upload failed: HTTP ${uploadResult.status}`);
      }

      // 4. Link the canonical object path to the hang. The API mints fresh
      // short-lived signed GET URLs at read time so private audio never has a
      // stable, unauthenticated URL.
      await attachHangVoiceMemo(parseInt(String(id)), {
        voiceMemoUrl: presigned.objectPath,
      });
      return presigned.objectPath;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["hang", id] });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert("Saved", "Voice memo attached to this hang.");
      router.back();
    },
    onError: (err) => {
      console.error(err);
      Alert.alert("Could not attach memo", "Please try again.");
    },
  });

  const save = async () => {
    if (!recordedUri || attachMutation.isPending) return;
    setUploading(true);
    try {
      await attachMutation.mutateAsync(recordedUri);
    } finally {
      setUploading(false);
    }
  };

  const playPreview = async () => {
    if (!recordedUri) return;
    try {
      player.seekTo(0);
      player.play();
    } catch (err) {
      console.warn("Preview playback failed", err);
    }
  };

  const recording = recorderState.isRecording;
  const hasRecording = !!recordedUri && !recording;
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
              testID="record-btn"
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
            <>
              <TouchableOpacity
                style={[styles.previewBtn, { borderColor: colors.stone }]}
                onPress={playPreview}
              >
                <Text style={[styles.smallBtnText, { color: colors.stone }]}>▶ PLAY</Text>
              </TouchableOpacity>
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={[styles.smallBtn, { borderColor: colors.stone }]}
                  onPress={reset}
                  disabled={uploading || attachMutation.isPending}
                >
                  <Text style={[styles.smallBtnText, { color: colors.stone }]}>RE-RECORD</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="attach-btn"
                  style={[styles.smallBtn, { borderColor: colors.terracotta }]}
                  onPress={save}
                  disabled={uploading || attachMutation.isPending}
                >
                  {uploading || attachMutation.isPending ? (
                    <ActivityIndicator color={colors.terracotta} />
                  ) : (
                    <Text style={[styles.smallBtnText, { color: colors.terracotta }]}>ATTACH →</Text>
                  )}
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>

        <HairlineDivider />
        <Text style={[styles.note, { color: colors.ink3 }]}>
          Pro feature · audio captured on device, stored privately to your hang.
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
  previewBtn: {
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderWidth: 1,
  },
  actionRow: { flexDirection: "row", gap: 14 },
  smallBtn: { paddingHorizontal: 22, paddingVertical: 12, borderWidth: 1, minWidth: 120, alignItems: "center" },
  smallBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  note: { fontSize: 11, fontFamily: SERIF_ITALIC, textAlign: "center", padding: 14 },
});
