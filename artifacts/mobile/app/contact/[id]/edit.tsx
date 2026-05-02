import React, { useState, useEffect } from "react";
import {
  View,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { HairlineDivider } from "@/components/HairlineDivider";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { SERIF_REGULAR } from "@/constants/typography";
import { useColors } from "@/hooks/useColors";
import { getContact, updateContact } from "@workspace/api-client-react";
import type { UpdateContactBody } from "@workspace/api-client-react";

type TierValue = "inner_5" | "sympathy_15" | "affinity_50" | "unranked";
type LocalityValue = "local" | "diaspora";

const TIER_OPTIONS: Array<{ value: TierValue; label: string }> = [
  { value: "inner_5", label: "inner 5" },
  { value: "sympathy_15", label: "sympathy 15" },
  { value: "affinity_50", label: "affinity 50" },
  { value: "unranked", label: "unranked" },
];

const LOCALITY_OPTIONS: Array<{ value: LocalityValue; label: string }> = [
  { value: "local", label: "local" },
  { value: "diaspora", label: "diaspora" },
];

export default function EditContactScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const [hydrated, setHydrated] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [tier, setTier] = useState<TierValue>("unranked");
  const [locality, setLocality] = useState<LocalityValue>("local");
  const [city, setCity] = useState("");
  const [howWeMet, setHowWeMet] = useState("");
  const [familyNotes, setFamilyNotes] = useState("");
  const [obsessionsText, setObsessionsText] = useState("");
  const [notes, setNotes] = useState("");

  const { data: contact, isLoading } = useQuery({
    queryKey: ["contact", id],
    queryFn: () => getContact(parseInt(id)),
    enabled: !!id,
  });

  useEffect(() => {
    if (contact && !hydrated) {
      setName(contact.name ?? "");
      setPhone(contact.phone ?? "");
      setEmail(contact.email ?? "");
      setTier((contact.tier as TierValue | undefined) ?? "unranked");
      setLocality((contact.locality as LocalityValue | undefined) ?? "local");
      setCity(contact.city ?? "");
      setHowWeMet(contact.howWeMet ?? "");
      setFamilyNotes(contact.familyNotes ?? "");
      setObsessionsText(contact.obsessions?.join(", ") ?? "");
      setNotes(contact.notes ?? "");
      setHydrated(true);
    }
  }, [contact, hydrated]);

  const mutation = useMutation({
    mutationFn: (body: UpdateContactBody) => updateContact(parseInt(id), body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      queryClient.invalidateQueries({ queryKey: ["contact", id] });
      router.back();
    },
    onError: () => Alert.alert("Error", "Could not update contact"),
  });

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert("Name required");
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

  if (isLoading || !hydrated) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={[styles.container, styles.center, { backgroundColor: colors.ink, paddingTop: topPad }]}>
          <ActivityIndicator color={colors.terracotta} />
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
          <TouchableOpacity onPress={handleSave} disabled={mutation.isPending}>
            <PT preset="meta" color={colors.terracotta}>
              {mutation.isPending ? "Saving…" : "Save  →"}
            </PT>
          </TouchableOpacity>
        </View>

        <View style={styles.titleRow}>
          <PT preset="serifDisplay">edit.</PT>
        </View>

        <HairlineDivider />

        <KeyboardAwareScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          bottomOffset={20}
          keyboardShouldPersistTaps="handled"
        >
          <Field label="Name">
            <TextInput
              value={name}
              onChangeText={setName}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="full name"
              placeholderTextColor={colors.stone}
            />
          </Field>
          <Field label="Phone">
            <TextInput
              value={phone}
              onChangeText={setPhone}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="phone"
              placeholderTextColor={colors.stone}
              keyboardType="phone-pad"
            />
          </Field>
          <Field label="Email">
            <TextInput
              value={email}
              onChangeText={setEmail}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="email"
              placeholderTextColor={colors.stone}
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </Field>
          <Field label="Tier">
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
          </Field>
          <Field label="Locality">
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
              placeholder="city"
              placeholderTextColor={colors.stone}
            />
          </Field>
          <Field label="How we met">
            <TextInput
              value={howWeMet}
              onChangeText={setHowWeMet}
              style={[styles.input, styles.multiline, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="the story of how you met"
              placeholderTextColor={colors.stone}
              multiline
            />
          </Field>
          <Field label="Family / partner">
            <TextInput
              value={familyNotes}
              onChangeText={setFamilyNotes}
              style={[styles.input, styles.multiline, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="kids, partner, family…"
              placeholderTextColor={colors.stone}
              multiline
            />
          </Field>
          <Field label="Obsessions">
            <TextInput
              value={obsessionsText}
              onChangeText={setObsessionsText}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="jazz, vinyl, civic tech"
              placeholderTextColor={colors.stone}
            />
          </Field>
          <Field label="Notes">
            <TextInput
              value={notes}
              onChangeText={setNotes}
              style={[styles.input, styles.multiline, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              placeholder="anything to remember"
              placeholderTextColor={colors.stone}
              multiline
            />
          </Field>

          <TouchableOpacity onPress={handleSave} disabled={mutation.isPending} style={styles.saveBtn}>
            <PT preset="cta" color={colors.terracotta}>
              {mutation.isPending ? "saving…" : "save changes  →"}
            </PT>
          </TouchableOpacity>
        </KeyboardAwareScrollView>
      </View>
    </>
  );
}

interface FieldProps {
  label: string;
  children: React.ReactNode;
}

function Field({ label, children }: FieldProps) {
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
  center: { alignItems: "center", justifyContent: "center" },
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
