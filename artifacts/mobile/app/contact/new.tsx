import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  Modal,
  FlatList,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { useRouter, Stack, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { useColors } from "@/hooks/useColors";
import {
  createContact,
  listGoogleContacts,
  type GoogleContact,
} from "@workspace/api-client-react";
import type { CreateContactBody } from "@workspace/api-client-react";
import { Eyebrow } from "@/components/Eyebrow";
import { HairlineDivider } from "@/components/HairlineDivider";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";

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

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [googlePicker, setGooglePicker] = useState<{
    open: boolean;
    loading: boolean;
    contacts: GoogleContact[];
    error: string | null;
  }>({ open: false, loading: false, contacts: [], error: null });

  const handleImportFromGoogle = async () => {
    setGooglePicker({ open: true, loading: true, contacts: [], error: null });
    try {
      const result = await listGoogleContacts();
      setGooglePicker({
        open: true,
        loading: false,
        contacts: result.contacts,
        error: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not load contacts.";
      const notConnected = msg.includes("not connected") || msg.includes("400");
      setGooglePicker({ open: false, loading: false, contacts: [], error: msg });
      if (notConnected) {
        Alert.alert(
          "Google Contacts not connected",
          "Connect your Google account in Set → Integrations first.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Connect", onPress: () => router.push("/integrations" as Href) },
          ],
        );
      } else {
        Alert.alert("Could not load Google Contacts", msg);
      }
    }
  };

  const handlePickGoogleContact = (c: GoogleContact) => {
    setName(c.name);
    if (c.email) setEmail(c.email);
    if (c.phone) setPhone(c.phone);
    setGooglePicker((p) => ({ ...p, open: false }));
  };
  const [tier, setTier] = useState<TierValue>("unranked");
  const [locality, setLocality] = useState<CreateContactBody["locality"]>("local");
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [country, setCountry] = useState("");
  const [timezone, setTimezone] = useState("");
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
      region: region.trim() || undefined,
      country: country.trim() || undefined,
      timezone: timezone.trim() || undefined,
      howWeMet: howWeMet.trim() || undefined,
      familyNotes: familyNotes.trim() || undefined,
      obsessions: obsessions.length ? obsessions : undefined,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: "New Contact",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          headerRight: () => (
            <TouchableOpacity onPress={handleSave} disabled={mutation.isPending}>
              <Text style={[styles.saveBtn, { color: colors.terracotta, opacity: mutation.isPending ? 0.5 : 1 }]}>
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
        <View style={styles.section}>
          <TouchableOpacity
            onPress={handleImportFromGoogle}
            style={[styles.importBtn, { borderColor: colors.ink2 }]}
            testID="import-from-google-btn"
          >
            <Text style={[styles.importBtnText, { color: colors.terracotta }]}>
              ↓ IMPORT FROM GOOGLE
            </Text>
          </TouchableOpacity>
        </View>
        <FieldText label="NAME *" value={name} onChange={setName} placeholder="Full name" />
        <FieldText label="PHONE" value={phone} onChange={setPhone} placeholder="Phone number" keyboardType="phone-pad" />
        <FieldText label="EMAIL" value={email} onChange={setEmail} placeholder="Email address" keyboardType="email-address" autoCap="none" />

        <View style={styles.section}>
          <Eyebrow>DUNBAR TIER</Eyebrow>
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

        <FieldText label="CITY" value={city} onChange={setCity} placeholder="Milwaukee, Chicago…" />
        <FieldText label="STATE / REGION" value={region} onChange={setRegion} placeholder="WA, NSW, …" />
        <FieldText label="COUNTRY" value={country} onChange={setCountry} placeholder="USA, JP, …" />
        <FieldText label="TIMEZONE" value={timezone} onChange={setTimezone} placeholder="America/Los_Angeles" autoCap="none" />
        <FieldText label="HOW WE MET" value={howWeMet} onChange={setHowWeMet} placeholder="The story of how you met" multiline />
        <FieldText label="FAMILY / PARTNER" value={familyNotes} onChange={setFamilyNotes} placeholder="Kids, partner, family info…" multiline />
        <FieldText label="OBSESSIONS" value={obsessionsText} onChange={setObsessionsText} placeholder="jazz, vinyl, civic tech (comma-separated)" />
        <FieldText label="NOTES" value={notes} onChange={setNotes} placeholder="Anything else worth remembering" multiline />

        <TouchableOpacity
          style={[styles.saveButton, { borderColor: colors.terracotta }]}
          onPress={handleSave}
          disabled={mutation.isPending}
        >
          <Text style={[styles.saveButtonText, { color: colors.terracotta }]}>
            {mutation.isPending ? "SAVING…" : "ADD TO CREW →"}
          </Text>
        </TouchableOpacity>
      </KeyboardAwareScrollView>

      <Modal
        visible={googlePicker.open}
        transparent
        animationType="fade"
        onRequestClose={() => setGooglePicker((p) => ({ ...p, open: false }))}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setGooglePicker((p) => ({ ...p, open: false }))}
        >
          <Pressable
            style={[styles.modalSheet, { backgroundColor: colors.ink, borderColor: colors.ink2 }]}
            onPress={() => {}}
          >
            <View style={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 12 }}>
              <Eyebrow color={colors.stone}>YOUR GOOGLE CONTACTS</Eyebrow>
              <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 12, marginTop: 4 }}>
                Tap one to pre-fill the form.
              </Text>
            </View>
            <HairlineDivider />
            {googlePicker.loading ? (
              <View style={{ padding: 36, alignItems: "center" }}>
                <ActivityIndicator color={colors.paper} />
              </View>
            ) : googlePicker.contacts.length === 0 ? (
              <View style={{ padding: 36, alignItems: "center" }}>
                <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC }}>
                  No contacts found in your Google account.
                </Text>
              </View>
            ) : (
              <FlatList
                data={googlePicker.contacts}
                keyExtractor={(item, idx) => `${item.name}-${idx}`}
                style={{ maxHeight: 420 }}
                ItemSeparatorComponent={HairlineDivider}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={{ paddingHorizontal: 18, paddingVertical: 12 }}
                    onPress={() => handlePickGoogleContact(item)}
                    testID={`google-contact-${item.name}`}
                  >
                    <Text style={{ color: colors.paper, fontFamily: SERIF, fontSize: 15 }}>
                      {item.name}
                    </Text>
                    <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 11, marginTop: 2 }}>
                      {[item.email, item.phone].filter(Boolean).join(" · ") || "—"}
                    </Text>
                  </TouchableOpacity>
                )}
              />
            )}
            <HairlineDivider />
            <TouchableOpacity
              style={{ paddingVertical: 14, alignItems: "center" }}
              onPress={() => setGooglePicker((p) => ({ ...p, open: false }))}
            >
              <Text style={{ color: colors.stone, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.6 }}>
                CANCEL
              </Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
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
  importBtn: {
    paddingVertical: 12,
    borderWidth: 1,
    alignItems: "center",
  },
  importBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 22,
  },
  modalSheet: {
    width: "100%",
    maxWidth: 420,
    borderWidth: 1,
  },
});
