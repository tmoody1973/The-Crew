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
import { Eyebrow } from "@/components/Eyebrow";
import { HairlineDivider } from "@/components/HairlineDivider";
import { SERIF, INTER_SB } from "@/constants/fonts";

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
  const [region, setRegion] = useState("");
  const [country, setCountry] = useState("");
  const [timezone, setTimezone] = useState("");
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
      setRegion(contact.region ?? "");
      setCountry(contact.country ?? "");
      setTimezone(contact.timezone ?? "");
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
      region: region.trim() || undefined,
      country: country.trim() || undefined,
      timezone: timezone.trim() || undefined,
      howWeMet: howWeMet.trim() || undefined,
      familyNotes: familyNotes.trim() || undefined,
      obsessions: obsessions.length ? obsessions : undefined,
      notes: notes.trim() || undefined,
    });
  };

  if (isLoading || !hydrated) {
    return (
      <>
        <Stack.Screen
          options={{
            title: "Edit Contact",
            headerStyle: { backgroundColor: colors.ink },
            headerTintColor: colors.paper,
            headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          }}
        />
        <View style={[styles.container, styles.center, { backgroundColor: colors.ink }]}>
          <ActivityIndicator color={colors.terracotta} />
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: "Edit Contact",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          headerRight: () => (
            <TouchableOpacity onPress={handleSave} disabled={mutation.isPending}>
              <Text style={[styles.saveBtn, { color: colors.terracotta }]}>
                {mutation.isPending ? "SAVING…" : "SAVE"}
              </Text>
            </TouchableOpacity>
          ),
        }}
      />
      <KeyboardAwareScrollView
        style={[styles.container, { backgroundColor: colors.ink }]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40, paddingTop: 18 }}
        bottomOffset={20}
        keyboardShouldPersistTaps="handled"
      >
        <FieldText label="NAME" value={name} onChange={setName} placeholder="Full name" />
        <FieldText label="PHONE" value={phone} onChange={setPhone} placeholder="Phone" keyboardType="phone-pad" />
        <FieldText label="EMAIL" value={email} onChange={setEmail} placeholder="Email" keyboardType="email-address" autoCap="none" />

        <View style={styles.section}>
          <Eyebrow>TIER</Eyebrow>
          <View style={{ height: 8 }} />
          <View style={styles.pillRow}>
            {TIER_OPTIONS.map((t) => {
              const active = tier === t.value;
              return (
                <TouchableOpacity
                  key={t.value}
                  onPress={() => setTier(t.value)}
                  style={[styles.pill, { borderColor: active ? colors.terracotta : colors.ink2 }]}
                >
                  <Text style={[styles.pillText, { color: active ? colors.terracotta : colors.paper }]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Eyebrow>LOCALITY</Eyebrow>
          <View style={{ height: 8 }} />
          <View style={styles.pillRow}>
            {LOCALITY_OPTIONS.map((l) => {
              const active = locality === l.value;
              return (
                <TouchableOpacity
                  key={l.value}
                  onPress={() => setLocality(l.value)}
                  style={[styles.pill, { borderColor: active ? colors.terracotta : colors.ink2 }]}
                >
                  <Text style={[styles.pillText, { color: active ? colors.terracotta : colors.paper }]}>
                    {l.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <FieldText label="CITY" value={city} onChange={setCity} placeholder="City" />
        <FieldText label="STATE / REGION" value={region} onChange={setRegion} placeholder="WA, NSW, …" />
        <FieldText label="COUNTRY" value={country} onChange={setCountry} placeholder="USA, JP, …" />
        <FieldText label="TIMEZONE" value={timezone} onChange={setTimezone} placeholder="America/Los_Angeles" autoCap="none" />
        <FieldText label="HOW WE MET" value={howWeMet} onChange={setHowWeMet} placeholder="The story…" multiline />
        <FieldText label="FAMILY / PARTNER" value={familyNotes} onChange={setFamilyNotes} placeholder="Kids, partner, family…" multiline />
        <FieldText label="OBSESSIONS" value={obsessionsText} onChange={setObsessionsText} placeholder="jazz, vinyl, civic tech (comma-separated)" />
        <FieldText label="NOTES" value={notes} onChange={setNotes} placeholder="Anything to remember" multiline />

        <TouchableOpacity
          style={[styles.saveButton, { borderColor: colors.terracotta }]}
          onPress={handleSave}
          disabled={mutation.isPending}
        >
          <Text style={[styles.saveButtonText, { color: colors.terracotta }]}>
            {mutation.isPending ? "SAVING…" : "SAVE CHANGES →"}
          </Text>
        </TouchableOpacity>
      </KeyboardAwareScrollView>
    </>
  );
}

function FieldText({
  label,
  value,
  onChange,
  placeholder,
  keyboardType,
  multiline,
  autoCap,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  keyboardType?: "default" | "email-address" | "phone-pad";
  multiline?: boolean;
  autoCap?: "none" | "sentences";
}) {
  const colors = useColors();
  return (
    <View style={styles.section}>
      <Eyebrow>{label}</Eyebrow>
      <View style={{ height: 6 }} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.stone}
        keyboardType={keyboardType}
        autoCapitalize={autoCap}
        multiline={multiline}
        style={[
          multiline ? styles.multiInput : styles.input,
          { color: colors.paper, borderBottomColor: colors.ink2 },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  section: { paddingHorizontal: 22, marginBottom: 18 },
  input: {
    fontSize: 15,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  multiInput: {
    fontSize: 15,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 70,
    textAlignVertical: "top",
  },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1 },
  pillText: { fontSize: 12, fontFamily: INTER_SB, letterSpacing: 1.2 },
  saveBtn: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  saveButton: {
    marginHorizontal: 22,
    paddingVertical: 16,
    borderWidth: 1,
    alignItems: "center",
    marginTop: 8,
  },
  saveButtonText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
