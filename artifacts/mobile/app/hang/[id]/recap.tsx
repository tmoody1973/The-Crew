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
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";

import { useColors } from "@/hooks/useColors";
import { HallHoursRuler } from "@/components/HallHoursRuler";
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
      <View style={[styles.container, styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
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
            title: "Hang Recap",
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.foreground,
          }}
        />
        <ScrollView
          style={[styles.container, { backgroundColor: colors.background }]}
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.recapHeader}>
            <Text style={[styles.recapTitle, { color: colors.foreground }]}>
              {hang.placeName || "Hang"} ✓
            </Text>
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.recapPhoto} resizeMode="cover" />
            ) : null}
            {recapNote ? (
              <Text
                style={[
                  styles.recapNote,
                  { color: colors.mutedForeground, borderLeftColor: colors.primary },
                ]}
              >
                "{recapNote}"
              </Text>
            ) : null}
          </View>

          <View style={styles.updatesSection}>
            {updates.map((update: HallHoursUpdate) => (
              <View
                key={update.contactId}
                style={[styles.updateCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={styles.updateHeader}>
                  <Text style={[styles.updateName, { color: colors.foreground }]}>{update.contactName}</Text>
                  <View style={[styles.gainBadge, { backgroundColor: colors.primary + "22" }]}>
                    <Text style={[styles.gainText, { color: colors.primary }]}>+{hoursAdded.toFixed(1)}h</Text>
                  </View>
                </View>
                <HallHoursRuler hours={update.newHours} previousHours={update.previousHours} showLabel />
              </View>
            ))}
          </View>

          {mostDrifting && (
            <View
              style={[
                styles.nextMoveCard,
                { backgroundColor: colors.secondary, borderColor: colors.border },
              ]}
            >
              <View style={styles.nextMoveHeader}>
                <View style={[styles.driftDot, { backgroundColor: colors.driftWarning }]} />
                <Text style={[styles.nextMoveLabel, { color: colors.mutedForeground }]}>
                  {mostDrifting.contact.name} still drifting · {mostDrifting.contact.daysSinceLastHang}d
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.nextMoveBtn, { backgroundColor: colors.primary }]}
                onPress={() => {
                  router.back();
                  router.push({
                    pathname: "/hang/new",
                    params: { contactId: mostDrifting.contactId },
                  });
                }}
              >
                <Text style={styles.nextMoveBtnText}>
                  Plan a hang with {mostDrifting.contact.name.split(" ")[0]} →
                </Text>
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity
            style={[styles.doneBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.back()}
          >
            <Text style={[styles.doneBtnText, { color: colors.foreground }]}>Done</Text>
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
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.foreground,
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
            {hang.placeName || "Saturday"} recap
          </Text>
          <Text style={[styles.sectionSubtitle, { color: colors.mutedForeground }]}>
            {duration} minutes · {attendees.length} {attendees.length === 1 ? "person" : "people"}
          </Text>
        </View>

        {/* Hall hours preview */}
        <View style={styles.previewSection}>
          <Text style={[styles.previewLabel, { color: colors.mutedForeground }]}>
            HALL HOURS PREVIEW
          </Text>
          {attendees.map((inv) => (
            <View
              key={inv.id}
              style={[styles.previewCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.previewHeader}>
                <Text style={[styles.previewName, { color: colors.foreground }]}>{inv.contact.name}</Text>
                <View style={[styles.previewGain, { backgroundColor: colors.primary + "22" }]}>
                  <Text style={[styles.previewGainText, { color: colors.primary }]}>
                    +{hoursAdded.toFixed(1)}h
                  </Text>
                </View>
              </View>
              <HallHoursRuler hours={inv.contact.totalHallHours} compact showLabel={false} />
              <Text style={[styles.previewHours, { color: colors.mutedForeground }]}>
                {inv.contact.totalHallHours}h →{" "}
                {(inv.contact.totalHallHours + Math.round(hoursAdded * 10) / 10).toFixed(1)}h
              </Text>
            </View>
          ))}
        </View>

        {/* Photo capture */}
        <View style={styles.noteSection}>
          <Text style={[styles.noteLabel, { color: colors.mutedForeground }]}>MEMORY PHOTO (optional)</Text>
          {photoUri ? (
            <View style={[styles.photoPreview, { borderColor: colors.border }]}>
              <Image source={{ uri: photoUri }} style={styles.photoImg} resizeMode="cover" />
              <TouchableOpacity
                style={[styles.photoRemove, { backgroundColor: "#000000aa" }]}
                onPress={() => setPhotoUri(null)}
              >
                <Feather name="x" size={14} color="#fff" />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.photoBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={handlePickPhoto}
              testID="add-photo-btn"
            >
              <Feather name="camera" size={18} color={colors.primary} />
              <Text style={[styles.photoBtnText, { color: colors.foreground }]}>Add a memory photo</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Memory note */}
        <View style={styles.noteSection}>
          <Text style={[styles.noteLabel, { color: colors.mutedForeground }]}>MEMORY NOTE (optional)</Text>
          <TextInput
            value={recapNote}
            onChangeText={setRecapNote}
            style={[
              styles.noteInput,
              { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground },
            ]}
            placeholder={`"the conversation about Marcus's dad" · one line`}
            placeholderTextColor={colors.mutedForeground}
            multiline
          />
        </View>

        <TouchableOpacity
          style={[styles.submitBtn, { backgroundColor: colors.primary }]}
          onPress={handleSubmit}
          disabled={recapMutation.isPending}
          testID="submit-recap-btn"
        >
          {recapMutation.isPending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.submitBtnText}>Log Hall hours</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  section: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 10 },
  sectionTitle: { fontSize: 22, fontFamily: "Inter_700Bold", letterSpacing: -0.3 },
  sectionSubtitle: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 4 },
  previewSection: { paddingHorizontal: 20, gap: 10 },
  previewLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1 },
  previewCard: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  previewHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  previewName: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  previewGain: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  previewGainText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  previewHours: { fontSize: 11, fontFamily: "Inter_400Regular" },
  noteSection: { paddingHorizontal: 20, marginTop: 20, gap: 8 },
  noteLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1 },
  photoBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 18,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  photoBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  photoPreview: {
    borderRadius: 12,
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
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  noteInput: {
    padding: 13,
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    minHeight: 80,
    textAlignVertical: "top",
  },
  submitBtn: {
    marginHorizontal: 20,
    marginTop: 24,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
  },
  submitBtnText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
  recapHeader: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 16, gap: 12 },
  recapTitle: { fontSize: 24, fontFamily: "Inter_700Bold" },
  recapPhoto: { width: "100%", height: 180, borderRadius: 12 },
  recapNote: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    fontStyle: "italic",
    borderLeftWidth: 3,
    paddingLeft: 12,
    lineHeight: 22,
  },
  updatesSection: { paddingHorizontal: 20, gap: 12 },
  updateCard: {
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  updateHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  updateName: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  gainBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  gainText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  nextMoveCard: {
    margin: 20,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  nextMoveHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  driftDot: { width: 8, height: 8, borderRadius: 4 },
  nextMoveLabel: { fontSize: 13, fontFamily: "Inter_500Medium", flex: 1 },
  nextMoveBtn: { paddingVertical: 12, borderRadius: 10, alignItems: "center" },
  nextMoveBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
  doneBtn: {
    marginHorizontal: 20,
    marginTop: 8,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
  },
  doneBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
});
