import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
} from "react-native";
import { useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { useColors } from "@/hooks/useColors";
import { createContact } from "@workspace/api-client-react";
import type { CreateContactBody } from "@workspace/api-client-react";
import { useAppContext } from "@/context/AppContext";

type TierValue = "inner_5" | "sympathy_15" | "affinity_50" | "unranked";

const TIER_OPTIONS: Array<{ value: TierValue; label: string }> = [
  { value: "inner_5", label: "Inner 5" },
  { value: "sympathy_15", label: "Sympathy 15" },
  { value: "affinity_50", label: "Affinity 50" },
  { value: "unranked", label: "Unranked" },
];

const LOCALITY_OPTIONS: Array<{ value: CreateContactBody["locality"]; label: string }> = [
  { value: "local", label: "Local" },
  { value: "diaspora", label: "Diaspora" },
];

export default function NewContactScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { userId } = useAppContext();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [tier, setTier] = useState<TierValue>("unranked");
  const [locality, setLocality] = useState<CreateContactBody["locality"]>("local");
  const [city, setCity] = useState("");
  const [howWeMet, setHowWeMet] = useState("");
  const [familyNotes, setFamilyNotes] = useState("");
  const [obsessionsText, setObsessionsText] = useState("");
  const [notes, setNotes] = useState("");

  const mutation = useMutation({
    mutationFn: (body: CreateContactBody) => createContact(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      router.back();
    },
    onError: () => Alert.alert("Error", "Could not save contact"),
  });

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert("Name required", "Please enter a name for this contact.");
      return;
    }
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const obsessions = obsessionsText
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean);
    mutation.mutate({
      userId,
      name: name.trim(),
      phone: phone.trim() || undefined,
      email: email.trim() || undefined,
      tier,
      locality,
      city: city.trim() || undefined,
      howWeMet: howWeMet.trim() || undefined,
      familyNotes: familyNotes.trim() || undefined,
      obsessions: obsessions.length ? obsessions : undefined,
      notes: notes.trim() || undefined,
    });
  };

  const tierColors: Record<TierValue, string> = {
    inner_5: colors.inner5,
    sympathy_15: colors.sympathy15,
    affinity_50: colors.affinity50,
    unranked: colors.unranked,
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: "New Contact",
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.foreground,
          headerRight: () => (
            <TouchableOpacity onPress={handleSave} disabled={mutation.isPending}>
              <Text style={[styles.saveBtn, { color: colors.primary, opacity: mutation.isPending ? 0.5 : 1 }]}>
                {mutation.isPending ? "Saving…" : "Save"}
              </Text>
            </TouchableOpacity>
          ),
        }}
      />
      <KeyboardAwareScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        bottomOffset={20}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>NAME *</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="Full name"
            placeholderTextColor={colors.mutedForeground}
            autoFocus
          />
        </View>

        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>CONTACT</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="Phone number"
            placeholderTextColor={colors.mutedForeground}
            keyboardType="phone-pad"
          />
          <TextInput
            value={email}
            onChangeText={setEmail}
            style={[styles.input, styles.inputGap, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="Email address"
            placeholderTextColor={colors.mutedForeground}
            keyboardType="email-address"
            autoCapitalize="none"
          />
        </View>

        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>DUNBAR TIER</Text>
          <View style={styles.optionsRow}>
            {TIER_OPTIONS.map((t) => (
              <TouchableOpacity
                key={t.value}
                onPress={() => setTier(t.value)}
                style={[
                  styles.optionPill,
                  {
                    backgroundColor: tier === t.value ? tierColors[t.value] : colors.secondary,
                    borderColor: tier === t.value ? tierColors[t.value] : colors.border,
                  },
                ]}
              >
                <Text style={[styles.optionText, { color: tier === t.value ? "#fff" : colors.mutedForeground }]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>LOCALITY</Text>
          <View style={styles.optionsRow}>
            {LOCALITY_OPTIONS.map((l) => (
              <TouchableOpacity
                key={l.value}
                onPress={() => setLocality(l.value)}
                style={[
                  styles.optionPill,
                  {
                    backgroundColor: locality === l.value ? colors.primary : colors.secondary,
                    borderColor: locality === l.value ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={[styles.optionText, { color: locality === l.value ? "#fff" : colors.mutedForeground }]}>
                  {l.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            value={city}
            onChangeText={setCity}
            style={[styles.input, styles.inputGap, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="City (e.g., Milwaukee, Chicago)"
            placeholderTextColor={colors.mutedForeground}
          />
        </View>

        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>HOW WE MET</Text>
          <TextInput
            value={howWeMet}
            onChangeText={setHowWeMet}
            style={[styles.input, styles.multiline, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="The story of how you met"
            placeholderTextColor={colors.mutedForeground}
            multiline
          />
        </View>

        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>FAMILY / PARTNER</Text>
          <TextInput
            value={familyNotes}
            onChangeText={setFamilyNotes}
            style={[styles.input, styles.multiline, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="Kids' names, partner, family info..."
            placeholderTextColor={colors.mutedForeground}
            multiline
          />
        </View>

        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>OBSESSIONS</Text>
          <TextInput
            value={obsessionsText}
            onChangeText={setObsessionsText}
            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="jazz, vinyl, civic tech (comma-separated)"
            placeholderTextColor={colors.mutedForeground}
          />
        </View>

        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>NOTES</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            style={[styles.input, styles.multiline, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="Anything else you want to remember"
            placeholderTextColor={colors.mutedForeground}
            multiline
          />
        </View>

        <TouchableOpacity
          style={[styles.saveButton, { backgroundColor: colors.primary }]}
          onPress={handleSave}
          disabled={mutation.isPending}
        >
          <Text style={styles.saveButtonText}>
            {mutation.isPending ? "Saving…" : "Add to Crew"}
          </Text>
        </TouchableOpacity>
      </KeyboardAwareScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  section: { paddingHorizontal: 20, marginBottom: 20 },
  label: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1,
    marginBottom: 8,
  },
  input: {
    padding: 13,
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  inputGap: { marginTop: 8 },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  optionsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  optionPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  optionText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  saveBtn: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  saveButton: {
    marginHorizontal: 20,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
    marginTop: 8,
  },
  saveButtonText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
});
