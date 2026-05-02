import React, { useState } from "react";
import {
  View,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  Platform,
} from "react-native";
import { useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { HairlineDivider } from "@/components/HairlineDivider";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { SERIF_REGULAR } from "@/constants/typography";
import { useColors } from "@/hooks/useColors";
import { createContact } from "@workspace/api-client-react";
import type { CreateContactBody } from "@workspace/api-client-react";

type TierValue = "inner_5" | "sympathy_15" | "affinity_50" | "unranked";

const TIER_OPTIONS: Array<{ value: TierValue; label: string }> = [
  { value: "inner_5", label: "inner 5" },
  { value: "sympathy_15", label: "sympathy 15" },
  { value: "affinity_50", label: "affinity 50" },
  { value: "unranked", label: "unranked" },
];

const LOCALITY_OPTIONS: Array<{ value: CreateContactBody["locality"]; label: string }> = [
  { value: "local", label: "local" },
  { value: "diaspora", label: "diaspora" },
];

export default function NewContactScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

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
    const obsessions = obsessionsText.split(",").map((o) => o.trim()).filter(Boolean);
    mutation.mutate({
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

  const topPad = Platform.OS === "web" ? 8 : insets.top;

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
          <TouchableOpacity onPress={handleSave} disabled={mutation.isPending}>
            <PT preset="meta" color={colors.terracotta}>
              {mutation.isPending ? "Saving…" : "Save  →"}
            </PT>
          </TouchableOpacity>
        </View>

        <View style={styles.titleRow}>
          <PT preset="serifDisplay">add to crew.</PT>
        </View>

        <HairlineDivider />

        <KeyboardAwareScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          bottomOffset={20}
          keyboardShouldPersistTaps="handled"
        >
          <FormField label="Name *">
            <TextInput
              value={name}
              onChangeText={setName}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="full name"
              placeholderTextColor={colors.stone}
              autoFocus
            />
          </FormField>

          <FormField label="Phone">
            <TextInput
              value={phone}
              onChangeText={setPhone}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="phone number"
              placeholderTextColor={colors.stone}
              keyboardType="phone-pad"
            />
          </FormField>

          <FormField label="Email">
            <TextInput
              value={email}
              onChangeText={setEmail}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="email address"
              placeholderTextColor={colors.stone}
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </FormField>

          <FormField label="Dunbar tier">
            <View style={styles.optionRow}>
              {TIER_OPTIONS.map((t) => {
                const active = tier === t.value;
                return (
                  <TouchableOpacity
                    key={t.value}
                    onPress={() => setTier(t.value)}
                    style={[styles.optionChip, active && { borderBottomColor: colors.terracotta, borderBottomWidth: 1 }]}
                  >
                    <PT preset="serifBody" color={active ? colors.paper : colors.stone}>
                      {t.label}
                    </PT>
                  </TouchableOpacity>
                );
              })}
            </View>
          </FormField>

          <FormField label="Locality">
            <View style={styles.optionRow}>
              {LOCALITY_OPTIONS.map((l) => {
                const active = locality === l.value;
                return (
                  <TouchableOpacity
                    key={l.value}
                    onPress={() => setLocality(l.value)}
                    style={[styles.optionChip, active && { borderBottomColor: colors.terracotta, borderBottomWidth: 1 }]}
                  >
                    <PT preset="serifBody" color={active ? colors.paper : colors.stone}>
                      {l.label}
                    </PT>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              value={city}
              onChangeText={setCity}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2, marginTop: 12 }]}
              placeholder="city (e.g., milwaukee, chicago)"
              placeholderTextColor={colors.stone}
            />
          </FormField>

          <FormField label="How we met">
            <TextInput
              value={howWeMet}
              onChangeText={setHowWeMet}
              style={[styles.input, styles.multiline, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="the story of how you met"
              placeholderTextColor={colors.stone}
              multiline
            />
          </FormField>

          <FormField label="Family / partner">
            <TextInput
              value={familyNotes}
              onChangeText={setFamilyNotes}
              style={[styles.input, styles.multiline, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="kids, partner, family info…"
              placeholderTextColor={colors.stone}
              multiline
            />
          </FormField>

          <FormField label="Obsessions">
            <TextInput
              value={obsessionsText}
              onChangeText={setObsessionsText}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="jazz, vinyl, civic tech (comma-separated)"
              placeholderTextColor={colors.stone}
            />
          </FormField>

          <FormField label="Notes">
            <TextInput
              value={notes}
              onChangeText={setNotes}
              style={[styles.input, styles.multiline, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="anything else worth remembering"
              placeholderTextColor={colors.stone}
              multiline
            />
          </FormField>

          <TouchableOpacity onPress={handleSave} disabled={mutation.isPending} style={styles.saveBtn}>
            <PT preset="cta" color={colors.terracotta}>
              {mutation.isPending ? "saving…" : "add to crew  →"}
            </PT>
          </TouchableOpacity>
        </KeyboardAwareScrollView>
      </View>
    </>
  );
}

interface FormFieldProps {
  label: string;
  children: React.ReactNode;
}

function FormField({ label, children }: FormFieldProps) {
  const colors = useColors();
  return (
    <View style={styles.fieldGroup}>
      <PT preset="eyebrow" color={colors.stone}>
        {label}
      </PT>
      <View style={{ marginTop: 6 }}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  titleRow: { paddingHorizontal: 20, paddingVertical: 16 },
  fieldGroup: { paddingHorizontal: 20, marginTop: 22, gap: 4 },
  input: {
    fontSize: 17,
    fontFamily: SERIF_REGULAR,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  multiline: { minHeight: 60, textAlignVertical: "top" },
  optionRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  optionChip: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "transparent",
  },
  saveBtn: { paddingVertical: 24, alignItems: "center", marginTop: 8 },
});
