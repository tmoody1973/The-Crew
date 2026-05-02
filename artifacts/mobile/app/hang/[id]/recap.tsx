import React, { useState, useCallback } from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";

import { ClaudeSuggestsCard } from "@/components/ClaudeSuggestsCard";
import { HairlineDivider } from "@/components/HairlineDivider";
import { HallHoursRuler } from "@/components/HallHoursRuler";
import { MonogramTile } from "@/components/MonogramTile";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { SERIF_REGULAR } from "@/constants/typography";
import { useColors } from "@/hooks/useColors";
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
          if (!result.canceled && result.assets[0]?.uri) setPhotoUri(result.assets[0].uri);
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
          if (!result.canceled && result.assets[0]?.uri) setPhotoUri(result.assets[0].uri);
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

  const topPad = Platform.OS === "web" ? 8 : insets.top;

  if (isLoading || !hang) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink, paddingTop: topPad }]}>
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
        <Stack.Screen options={{ headerShown: false }} />
        <View style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}>
          <StatusBarRow />
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={() => router.back()}>
              <PT preset="meta" color={colors.stone}>
                ← Done
              </PT>
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
            showsVerticalScrollIndicator={false}
          >
            {/* Hero */}
            <View style={styles.hero}>
              <PT preset="eyebrow" color={colors.stone}>
                Recap · saved
              </PT>
              <PT preset="serifDisplay" style={styles.heroTitle}>
                {(hang.placeName || "the hang").toLowerCase()}.
              </PT>
              <PT preset="meta" color={colors.stone}>
                +{hoursAdded.toFixed(1)}H ADDED · {attendees.length}{" "}
                {attendees.length === 1 ? "PERSON" : "PEOPLE"}
              </PT>
            </View>

            {photoUri && (
              <View style={styles.polaroid}>
                <Image source={{ uri: photoUri }} style={styles.polaroidImg} resizeMode="cover" />
                {recapNote ? (
                  <PT preset="serifItalic" color={colors.ink} style={styles.polaroidCaption}>
                    "{recapNote}"
                  </PT>
                ) : null}
              </View>
            )}

            {!photoUri && recapNote ? (
              <View style={styles.noteOnly}>
                <PT preset="serifItalic" color={colors.stone} style={{ fontSize: 17, lineHeight: 24 }}>
                  "{recapNote}"
                </PT>
              </View>
            ) : null}

            <HairlineDivider />

            <View style={styles.section}>
              <PT preset="eyebrow" color={colors.stone}>
                Hall hours
              </PT>
            </View>

            {updates.map((u) => (
              <View key={u.contactId} style={styles.updateBlock}>
                <View style={styles.updateHeader}>
                  <MonogramTile name={u.contactName} active />
                  <View style={{ flex: 1, gap: 4 }}>
                    <PT preset="serifBody" style={{ fontSize: 18 }}>
                      {u.contactName.toLowerCase()}
                    </PT>
                    <PT preset="meta" color={colors.terracotta}>
                      +{hoursAdded.toFixed(1)}H · NOW {u.newHours}H
                    </PT>
                  </View>
                </View>
                <View style={styles.rulerWrap}>
                  <HallHoursRuler hours={u.newHours} previousHours={u.previousHours} showLabel />
                </View>
                <HairlineDivider soft />
              </View>
            ))}

            {mostDrifting && (
              <View style={styles.nextMove}>
                <ClaudeSuggestsCard label="↑ Next move">
                  <PT preset="serifTitle" style={{ fontSize: 20 }}>
                    plan one with {mostDrifting.contact.name.split(" ")[0].toLowerCase()}.
                  </PT>
                  <PT preset="serifItalic" color={colors.stone} style={{ marginTop: 6 }}>
                    {mostDrifting.contact.daysSinceLastHang}d since last hang — drift creeping in.
                  </PT>
                  <TouchableOpacity
                    style={styles.nextMoveBtn}
                    onPress={() => {
                      router.back();
                      router.push({
                        pathname: "/hang/new",
                        params: { contactId: mostDrifting.contactId },
                      });
                    }}
                  >
                    <PT preset="cta" color={colors.terracotta}>
                      + plan a hang  →
                    </PT>
                  </TouchableOpacity>
                </ClaudeSuggestsCard>
              </View>
            )}

            <TouchableOpacity onPress={() => router.back()} style={styles.doneBtn}>
              <PT preset="cta" color={colors.stone}>
                done
              </PT>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}>
        <StatusBarRow />
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()}>
            <PT preset="meta" color={colors.stone}>
              ← Cancel
            </PT>
          </TouchableOpacity>
          <PT preset="meta" color={colors.stone}>
            Recap
          </PT>
          <View style={{ width: 50 }} />
        </View>

        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 110 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Hero */}
          <View style={styles.hero}>
            <PT preset="eyebrow" color={colors.stone}>
              Log it
            </PT>
            <PT preset="serifDisplay" style={styles.heroTitle}>
              {(hang.placeName || "the hang").toLowerCase()}.
            </PT>
            <PT preset="meta" color={colors.stone}>
              {duration} MINUTES · {attendees.length} {attendees.length === 1 ? "PERSON" : "PEOPLE"}
            </PT>
          </View>

          <HairlineDivider />

          {/* Preview */}
          <View style={styles.section}>
            <PT preset="eyebrow" color={colors.stone}>
              Hall hours preview
            </PT>
          </View>
          {attendees.map((inv) => (
            <View key={inv.id} style={styles.updateBlock}>
              <View style={styles.updateHeader}>
                <MonogramTile name={inv.contact.name} />
                <View style={{ flex: 1, gap: 4 }}>
                  <PT preset="serifBody" style={{ fontSize: 18 }}>
                    {inv.contact.name.toLowerCase()}
                  </PT>
                  <PT preset="meta" color={colors.stone}>
                    {inv.contact.totalHallHours}H → {(inv.contact.totalHallHours + Math.round(hoursAdded * 10) / 10).toFixed(1)}H
                  </PT>
                </View>
                <PT preset="tag" color={colors.terracotta}>
                  +{hoursAdded.toFixed(1)}H
                </PT>
              </View>
              <View style={styles.rulerWrap}>
                <HallHoursRuler hours={inv.contact.totalHallHours} compact showLabel={false} />
              </View>
              <HairlineDivider soft />
            </View>
          ))}

          {/* Photo */}
          <View style={styles.section}>
            <PT preset="eyebrow" color={colors.stone}>
              Memory photo · optional
            </PT>
          </View>
          {photoUri ? (
            <View style={styles.photoPreview}>
              <Image source={{ uri: photoUri }} style={styles.photoImg} resizeMode="cover" />
              <TouchableOpacity onPress={() => setPhotoUri(null)} style={styles.photoRemove}>
                <PT preset="meta" color={colors.paper}>
                  ✕  REMOVE
                </PT>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={handlePickPhoto} style={styles.photoBtn} testID="add-photo-btn">
              <PT preset="cta" color={colors.terracotta}>
                + add a polaroid  →
              </PT>
            </TouchableOpacity>
          )}

          {/* Note */}
          <View style={styles.section}>
            <PT preset="eyebrow" color={colors.stone}>
              Memory note · optional
            </PT>
          </View>
          <View style={styles.noteWrap}>
            <TextInput
              value={recapNote}
              onChangeText={setRecapNote}
              style={[styles.noteInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder={`"the conversation about marcus's dad" · one line`}
              placeholderTextColor={colors.stone}
              multiline
            />
          </View>
        </ScrollView>

        {/* Bottom CTA */}
        <View style={[styles.bottomBar, { borderTopColor: colors.ink2, paddingBottom: insets.bottom + 12 }]}>
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={recapMutation.isPending}
            style={styles.bottomCta}
            testID="submit-recap-btn"
          >
            {recapMutation.isPending ? (
              <ActivityIndicator color={colors.terracotta} />
            ) : (
              <PT preset="cta" color={colors.terracotta}>
                log Hall hours  →
              </PT>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  hero: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 18, gap: 6 },
  heroTitle: { fontSize: 32, lineHeight: 36, marginVertical: 4 },
  section: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 8 },
  polaroid: {
    marginHorizontal: 28,
    marginVertical: 12,
    backgroundColor: "#f4f1e8",
    padding: 12,
    paddingBottom: 18,
  },
  polaroidImg: { width: "100%", height: 200 },
  polaroidCaption: { marginTop: 12, textAlign: "center", fontSize: 15 },
  noteOnly: { paddingHorizontal: 24, paddingVertical: 12 },
  updateBlock: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 12,
  },
  updateHeader: { flexDirection: "row", alignItems: "center", gap: 14 },
  rulerWrap: { paddingTop: 4 },
  photoPreview: {
    marginHorizontal: 20,
    marginTop: 4,
    position: "relative",
  },
  photoImg: { width: "100%", height: 200 },
  photoRemove: {
    position: "absolute",
    top: 8,
    right: 8,
    backgroundColor: "rgba(26,29,41,0.75)",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  photoBtn: {
    paddingHorizontal: 20,
    paddingVertical: 18,
    alignItems: "center",
  },
  noteWrap: { paddingHorizontal: 20 },
  noteInput: {
    fontSize: 17,
    fontFamily: SERIF_REGULAR,
    minHeight: 80,
    textAlignVertical: "top",
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
  },
  nextMove: { paddingHorizontal: 20, paddingTop: 24 },
  nextMoveBtn: { marginTop: 12, alignItems: "flex-start" },
  doneBtn: { paddingVertical: 28, alignItems: "center" },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bottomCta: {
    paddingVertical: 18,
    alignItems: "center",
  },
});
