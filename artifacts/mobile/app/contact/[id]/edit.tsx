import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { getContact, updateContact } from "@workspace/api-client-react";
import type { UpdateContactBody } from "@workspace/api-client-react";

type TierValue = "inner_5" | "sympathy_15" | "affinity_50" | "unranked";
type LocalityValue = "local" | "diaspora";

const TIER_OPTIONS: Array<{ value: TierValue; label: string }> = [
  { value: "inner_5", label: "Inner 5" },
  { value: "sympathy_15", label: "Sympathy 15" },
  { value: "affinity_50", label: "Affinity 50" },
  { value: "unranked", label: "Unranked" },
];

const LOCALITY_OPTIONS: Array<{ value: LocalityValue; label: string }> = [
  { value: "local", label: "Local" },
  { value: "diaspora", label: "Diaspora" },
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

  // Hydrate form state when contact data arrives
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
    if (!name.trim()) { Alert.alert("Name required"); return; }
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

  const tierColors: Record<TierValue, string> = {
    inner_5: colors.inner5,
    sympathy_15: colors.sympathy15,
    affinity_50: colors.affinity50,
    unranked: colors.unranked,
  };

  if (isLoading || !hydrated) {
    return (
      <>
        <Stack.Screen options={{ title: "Edit Contact", headerStyle: { backgroundColor: colors.background }, headerTintColor: colors.foreground }} />
        <View style={[styles.container, styles.center, { backgroundColor: colors.background }]}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: "Edit Contact",
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.foreground,
          headerRight: () => (
            <TouchableOpacity onPress={handleSave} disabled={mutation.isPending}>
              <Text style={[styles.saveBtn, { color: colors.primary }]}>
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
          <Text style={[styles.label, { color: colors.mutedForeground }]}>NAME</Text>
          <TextInput value={name} onChangeText={setName}
            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="Full name" placeholderTextColor={colors.mutedForeground} />
        </View>
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>CONTACT</Text>
          <TextInput value={phone} onChangeText={setPhone}
            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="Phone" placeholderTextColor={colors.mutedForeground} keyboardType="phone-pad" />
          <TextInput value={email} onChangeText={setEmail}
            style={[styles.input, styles.inputGap, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="Email" placeholderTextColor={colors.mutedForeground} keyboardType="email-address" autoCapitalize="none" />
        </View>
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>TIER</Text>
          <View style={styles.optionsRow}>
            {TIER_OPTIONS.map((t) => (
              <TouchableOpacity key={t.value} onPress={() => setTier(t.value)}
                style={[styles.optionPill, {
                  backgroundColor: tier === t.value ? tierColors[t.value] : colors.secondary,
                  borderColor: tier === t.value ? tierColors[t.value] : colors.border,
                }]}>
                <Text style={[styles.optionText, { color: tier === t.value ? "#fff" : colors.mutedForeground }]}>{t.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>LOCALITY</Text>
          <View style={styles.optionsRow}>
            {LOCALITY_OPTIONS.map((l) => (
              <TouchableOpacity key={l.value} onPress={() => setLocality(l.value)}
                style={[styles.optionPill, {
                  backgroundColor: locality === l.value ? colors.primary : colors.secondary,
                  borderColor: locality === l.value ? colors.primary : colors.border,
                }]}>
                <Text style={[styles.optionText, { color: locality === l.value ? "#fff" : colors.mutedForeground }]}>{l.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput value={city} onChangeText={setCity}
            style={[styles.input, styles.inputGap, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="City" placeholderTextColor={colors.mutedForeground} />
        </View>
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>HOW WE MET</Text>
          <TextInput value={howWeMet} onChangeText={setHowWeMet}
            style={[styles.input, styles.multiline, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="The story of how you met" placeholderTextColor={colors.mutedForeground} multiline />
        </View>
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>FAMILY / PARTNER</Text>
          <TextInput value={familyNotes} onChangeText={setFamilyNotes}
            style={[styles.input, styles.multiline, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="Kids, partner, family…" placeholderTextColor={colors.mutedForeground} multiline />
        </View>
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>OBSESSIONS</Text>
          <TextInput value={obsessionsText} onChangeText={setObsessionsText}
            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="jazz, vinyl, civic tech (comma-separated)" placeholderTextColor={colors.mutedForeground} />
        </View>
        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>NOTES</Text>
          <TextInput value={notes} onChangeText={setNotes}
            style={[styles.input, styles.multiline, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            placeholder="Anything to remember" placeholderTextColor={colors.mutedForeground} multiline />
        </View>
        <TouchableOpacity style={[styles.saveButton, { backgroundColor: colors.primary }]} onPress={handleSave} disabled={mutation.isPending}>
          <Text style={styles.saveButtonText}>{mutation.isPending ? "Saving…" : "Save Changes"}</Text>
        </TouchableOpacity>
      </KeyboardAwareScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  section: { paddingHorizontal: 20, marginBottom: 20 },
  label: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1, marginBottom: 8 },
  input: { padding: 13, borderRadius: 10, borderWidth: 1, fontSize: 14, fontFamily: "Inter_400Regular" },
  inputGap: { marginTop: 8 },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  optionsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  optionPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  optionText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  saveBtn: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  saveButton: { marginHorizontal: 20, paddingVertical: 16, borderRadius: 14, alignItems: "center", marginTop: 8 },
  saveButtonText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
});
