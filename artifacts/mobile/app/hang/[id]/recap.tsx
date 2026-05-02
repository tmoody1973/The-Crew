import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";

import { useColors } from "@/hooks/useColors";
import { HallHoursRuler } from "@/components/HallHoursRuler";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { PrintHeader } from "@/components/PrintHeader";
import { MonogramTile } from "@/components/MonogramTile";
import { SERIF, SERIF_ITALIC, INTER_SB, INTER_MED } from "@/constants/fonts";
import {
  getHang,
  submitHangRecap,
  type InvitationWithContact,
  type HallHoursUpdate,
  type HangRecapResult,
} from "@workspace/api-client-react";

export default function HangRecapScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [recapNote, setRecapNote] = useState("");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [recapResult, setRecapResult] = useState<HangRecapResult | null>(null);

  const { data: hang, isLoading } = useQuery({
    queryKey: ["hang", id],
    queryFn: () => getHang(parseInt(id)),
  });

  const recapMutation = useMutation({
    mutationFn: (body: { durationMinutes: number; recapNote?: string; recapPhotoUrl?: string }) =>
      submitHangRecap(parseInt(id), body),
    onSuccess: async (data) => {
      setRecapResult(data);
      setSubmitted(true);
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
      await queryClient.invalidateQueries({ queryKey: ["hangs"] });
      await queryClient.invalidateQueries({ queryKey: ["hang", id] });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    onError: () => Alert.alert("Error", "Could not submit recap"),
  });

  const handlePickPhoto = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (Platform.OS === "web") {
      Alert.alert("Not available on web", "Use the iOS or Android app to capture a photo.");
      return;
    }
    Alert.alert("Add a memory photo", "Capture a moment from this hang", [
      {
        text: "Camera",
        onPress: async () => {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (perm.status !== "granted") {
            Alert.alert("Permission needed", "Allow camera access to take photos.");
            return;
          }
          const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 0.7,
            allowsEditing: true,
            aspect: [4, 3],
          });
          if (!result.canceled && result.assets[0]?.uri) {
            setPhotoUri(result.assets[0].uri);
          }
        },
      },
      {
        text: "Photo library",
        onPress: async () => {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (perm.status !== "granted") {
            Alert.alert("Permission needed", "Allow photo access to pick an image.");
            return;
          }
          const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 0.7,
            allowsEditing: true,
            aspect: [4, 3],
          });
          if (!result.canceled && result.assets[0]?.uri) {
            setPhotoUri(result.assets[0].uri);
          }
        },
      },
      { text: "Cancel", style: "cancel" },
    ]);
  }, []);

  const handleSubmit = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    recapMutation.mutate({
      durationMinutes: hang?.durationMinutes ?? 90,
      recapNote: recapNote.trim() || undefined,
      recapPhotoUrl: photoUri ?? undefined,
    });
  };

  if (isLoading || !hang) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  const invitations = hang.invitations ?? [];
  const attendees = invitations.filter((i) => ["yes", "sent", "drafted"].includes(i.status));
  const duration = hang.durationMinutes ?? 90;
  const hoursAdded = duration / 60;

  if (submitted && recapResult) {
    const updates: HallHoursUpdate[] = recapResult.updatedContacts ?? [];
    const mostDrifting = invitations
      .slice()
      .sort(
        (a: InvitationWithContact, b: InvitationWithContact) =>
          (b.contact.daysSinceLastHang ?? 0) - (a.contact.daysSinceLastHang ?? 0),
      )[0];

    return (
      <>
        <Stack.Screen
          options={{
            title: "Recap",
            headerStyle: { backgroundColor: colors.ink },
            headerTintColor: colors.paper,
            headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          }}
        />
        <ScrollView
          style={[styles.container, { backgroundColor: colors.ink }]}
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
        >
          <PrintHeader
            title={hang.placeName || "The Hang"}
            eyebrow="LOGGED ✓"
            meta={`${(hoursAdded).toFixed(1)}h added · ${attendees.length} attendees`}
          />

          {photoUri ? (
            <Image source={{ uri: photoUri }} style={styles.recapPhoto} resizeMode="cover" />
          ) : null}

          {recapNote ? (
            <View style={styles.noteQuoteWrap}>
              <Text style={[styles.noteQuote, { color: colors.paper, borderLeftColor: colors.terracotta }]}>
                "{recapNote}"
              </Text>
            </View>
          ) : null}

          {hang.recapVoiceMemoUrl ? (
            <View style={{ paddingHorizontal: 22, paddingTop: 18 }}>
              <Eyebrow>VOICE MEMO</Eyebrow>
              <View style={{ height: 8 }} />
              <VoiceMemoPlayer url={hang.recapVoiceMemoUrl} />
            </View>
          ) : null}

          <View style={styles.updatesWrap}>
            <View style={{ paddingHorizontal: 22 }}>
              <Eyebrow>HALL HOURS LEDGER</Eyebrow>
              <View style={{ height: 8 }} />
              <HairlineDivider />
            </View>
            {updates.map((update: HallHoursUpdate) => (
              <View key={update.contactId} style={styles.updateRow}>
                <View style={styles.updateHead}>
                  <MonogramTile name={update.contactName} size={32} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.updateName, { color: colors.paper }]}>{update.contactName}</Text>
                    <Text style={[styles.updateDelta, { color: colors.terracotta }]}>
                      +{hoursAdded.toFixed(1)}H
                    </Text>
                  </View>
                </View>
                <View style={{ height: 8 }} />
                <HallHoursRuler hours={update.newHours} previousHours={update.previousHours} showLabel />
                <View style={{ height: 12 }} />
                <HairlineDivider />
              </View>
            ))}
          </View>

          {mostDrifting && (
            <View style={styles.nextMoveBlock}>
              <DottedDivider color={colors.terracotta} />
              <View style={{ height: 14 }} />
              <Eyebrow color={colors.terracotta}>STILL DRIFTING</Eyebrow>
              <View style={{ height: 8 }} />
              <Text style={[styles.driftLine, { color: colors.paper }]}>
                {mostDrifting.contact.name} · {mostDrifting.contact.daysSinceLastHang ?? "—"}d
              </Text>
              <TouchableOpacity
                style={[styles.nextBtn, { borderColor: colors.terracotta }]}
                onPress={() => {
                  router.back();
                  router.push({
                    pathname: "/hang/new",
                    params: { contactId: mostDrifting.contactId },
                  });
                }}
              >
                <Text style={[styles.nextBtnText, { color: colors.terracotta }]}>
                  PLAN A HANG WITH {mostDrifting.contact.name.split(" ")[0].toUpperCase()} →
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity
            style={[styles.doneBtn, { borderColor: colors.ink2 }]}
            onPress={() => router.back()}
          >
            <Text style={[styles.doneBtnText, { color: colors.paper }]}>DONE</Text>
          </TouchableOpacity>
        </ScrollView>
      </>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: "Log Hang",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor: colors.ink }]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <PrintHeader
          title={`${hang.placeName || "Saturday"}`}
          eyebrow="RECAP"
          meta={`${duration} minutes · ${attendees.length} ${attendees.length === 1 ? "person" : "people"}`}
        />

        <View style={{ paddingHorizontal: 22, paddingTop: 18 }}>
          <Eyebrow>MEMORY NOTE</Eyebrow>
          <View style={{ height: 8 }} />
          <TextInput
            value={recapNote}
            onChangeText={setRecapNote}
            style={[styles.noteInput, { color: colors.paper, borderColor: colors.ink2 }]}
            placeholder="the conversation about Marcus's dad …"
            placeholderTextColor={colors.stone}
            multiline
          />
        </View>

        <View style={{ paddingHorizontal: 22, paddingTop: 14 }}>
          {hang.recapVoiceMemoUrl ? (
            <VoiceMemoPlayer url={hang.recapVoiceMemoUrl} />
          ) : null}
          <TouchableOpacity
            style={[styles.voiceMemoBtn, { borderColor: colors.terracotta }]}
            onPress={() => router.push(`/hang/${id}/voice-memo` as Href)}
          >
            <Text style={[styles.voiceMemoText, { color: colors.terracotta }]}>
              {hang.recapVoiceMemoUrl
                ? "◆ PRO · RE-RECORD MEMO →"
                : "◆ PRO · DICTATE A 30-SECOND MEMO →"}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={{ paddingHorizontal: 22, paddingTop: 18 }}>
          <Eyebrow>MEMORY PHOTO</Eyebrow>
          <View style={{ height: 8 }} />
          {photoUri ? (
            <View style={[styles.photoPreview, { borderColor: colors.ink2 }]}>
              <Image source={{ uri: photoUri }} style={styles.photoImg} resizeMode="cover" />
              <TouchableOpacity
                style={[styles.photoRemove, { backgroundColor: colors.ink }]}
                onPress={() => setPhotoUri(null)}
              >
                <Text style={[styles.photoRemoveText, { color: colors.paper }]}>✕</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.photoBtn, { borderColor: colors.ink2 }]}
              onPress={handlePickPhoto}
              testID="add-photo-btn"
            >
              <Text style={[styles.photoBtnText, { color: colors.stone }]}>＋ ADD PHOTO</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={{ paddingHorizontal: 22, paddingTop: 22 }}>
          <Eyebrow>PREVIEW · HALL HOURS</Eyebrow>
          <View style={{ height: 8 }} />
          <HairlineDivider />
        </View>
        {attendees.map((inv) => (
          <View key={inv.id} style={styles.previewRow}>
            <View style={styles.updateHead}>
              <MonogramTile name={inv.contact.name} size={32} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.updateName, { color: colors.paper }]}>{inv.contact.name}</Text>
                <Text style={[styles.updateDelta, { color: colors.terracotta }]}>
                  {inv.contact.totalHallHours}H → {(inv.contact.totalHallHours + Math.round(hoursAdded * 10) / 10).toFixed(1)}H
                </Text>
              </View>
            </View>
            <View style={{ height: 8 }} />
            <HallHoursRuler hours={inv.contact.totalHallHours} compact showLabel={false} />
            <View style={{ height: 12 }} />
            <HairlineDivider />
          </View>
        ))}

        <TouchableOpacity
          style={[styles.submitBtn, { borderColor: colors.terracotta }]}
          onPress={handleSubmit}
          disabled={recapMutation.isPending}
          testID="submit-recap-btn"
        >
          {recapMutation.isPending ? (
            <ActivityIndicator color={colors.terracotta} />
          ) : (
            <Text style={[styles.submitBtnText, { color: colors.terracotta }]}>LOG HALL HOURS →</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </>
  );
}

function VoiceMemoPlayer({ url }: { url: string }) {
  const colors = useColors();
  const player = useAudioPlayer({ uri: url });
  const status = useAudioPlayerStatus(player);

  const togglePlayback = () => {
    if (status.playing) {
      player.pause();
    } else {
      if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration)) {
        player.seekTo(0);
      }
      player.play();
    }
  };

  const fmt = (s: number) => {
    if (!Number.isFinite(s) || s < 0) s = 0;
    const total = Math.floor(s);
    const m = Math.floor(total / 60);
    const sec = total % 60;
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };

  const total = status.duration > 0 ? status.duration : 30;
  const progress = total > 0 ? Math.min(1, Math.max(0, status.currentTime / total)) : 0;

  return (
    <View style={[playerStyles.wrap, { borderColor: colors.ink2 }]} testID="voice-memo-player">
      <TouchableOpacity
        onPress={togglePlayback}
        style={[playerStyles.btn, { borderColor: colors.terracotta }]}
        testID="voice-memo-play-btn"
      >
        <Text style={[playerStyles.btnText, { color: colors.terracotta }]}>
          {status.playing ? "■" : "▶"}
        </Text>
      </TouchableOpacity>
      <View style={{ flex: 1 }}>
        <View style={[playerStyles.track, { backgroundColor: colors.ink2 }]}>
          <View
            style={[
              playerStyles.fill,
              { backgroundColor: colors.terracotta, width: `${progress * 100}%` },
            ]}
          />
        </View>
        <Text style={[playerStyles.time, { color: colors.stone }]}>
          {fmt(status.currentTime)} / {fmt(total)}
        </Text>
      </View>
    </View>
  );
}

const playerStyles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  btn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { fontSize: 16, fontFamily: SERIF, lineHeight: 18 },
  track: { height: 3, borderRadius: 2, overflow: "hidden" },
  fill: { height: 3 },
  time: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 6 },
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  recapPhoto: { width: "100%", height: 220, marginTop: 14 },
  noteQuoteWrap: { paddingHorizontal: 22, paddingTop: 18 },
  noteQuote: {
    fontSize: 17,
    fontFamily: SERIF,
    fontStyle: "italic",
    lineHeight: 25,
    paddingLeft: 14,
    borderLeftWidth: 2,
  },
  updatesWrap: { paddingTop: 24 },
  updateRow: { paddingHorizontal: 22, paddingTop: 14 },
  updateHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  updateName: { fontSize: 16, fontFamily: SERIF, letterSpacing: -0.2 },
  updateDelta: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 2 },
  previewRow: { paddingHorizontal: 22, paddingTop: 14 },
  noteInput: {
    fontSize: 14,
    fontFamily: SERIF,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 90,
    textAlignVertical: "top",
  },
  photoBtn: {
    paddingVertical: 30,
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
  },
  photoBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  photoPreview: {
    borderWidth: 1,
    overflow: "hidden",
    position: "relative",
  },
  photoImg: { width: "100%", height: 180 },
  photoRemove: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  photoRemoveText: { fontSize: 14, fontFamily: SERIF },
  nextMoveBlock: { paddingHorizontal: 22, paddingTop: 22 },
  driftLine: { fontSize: 18, fontFamily: SERIF, letterSpacing: -0.2 },
  nextBtn: { marginTop: 14, paddingVertical: 14, borderWidth: 1, alignItems: "center" },
  nextBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  doneBtn: {
    marginHorizontal: 22,
    marginTop: 18,
    paddingVertical: 14,
    borderWidth: 1,
    alignItems: "center",
  },
  doneBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  voiceMemoBtn: {
    paddingVertical: 12,
    borderWidth: 1,
    alignItems: "center",
  },
  voiceMemoText: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  submitBtn: {
    marginHorizontal: 22,
    marginTop: 24,
    paddingVertical: 16,
    borderWidth: 1,
    alignItems: "center",
  },
  submitBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
