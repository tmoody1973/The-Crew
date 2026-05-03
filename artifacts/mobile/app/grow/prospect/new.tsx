import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, Platform } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { Eyebrow } from "@/components/Eyebrow";
import { DottedDivider } from "@/components/DottedDivider";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import { createProspect } from "@workspace/api-client-react";

export default function NewProspectScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [notes, setNotes] = useState("");
  const [source, setSource] = useState<"manual" | "bridge" | "regulars" | "audience">("manual");

  const m = useMutation({
    mutationFn: () => createProspect({ name, city: city || undefined, notes: notes || undefined, source }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
      router.back();
    },
    onError: () => Alert.alert("Could not save", "Please try again."),
  });

  return (
    <>
      <Stack.Screen
        options={{
          title: "New Prospect",
          presentation: "modal",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.ink }}
        contentContainerStyle={{ padding: 22, paddingBottom: insets.bottom + 40 }}
      >
        <Eyebrow>WHO</Eyebrow>
        <View style={{ height: 6 }} />
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Name"
          placeholderTextColor={colors.stone}
          style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
        />
        <View style={{ height: 18 }} />
        <Eyebrow>CITY</Eyebrow>
        <View style={{ height: 6 }} />
        <TextInput
          value={city}
          onChangeText={setCity}
          placeholder="optional"
          placeholderTextColor={colors.stone}
          style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
        />
        <View style={{ height: 18 }} />
        <Eyebrow>SOURCE</Eyebrow>
        <View style={{ height: 8 }} />
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          {(["manual", "bridge", "regulars", "audience"] as const).map((s) => {
            const active = source === s;
            return (
              <TouchableOpacity
                key={s}
                onPress={() => setSource(s)}
                style={[
                  styles.chip,
                  { borderColor: active ? colors.paper : colors.ink2 },
                ]}
              >
                <Text style={{ color: active ? colors.paper : colors.stone, fontFamily: INTER_SB, fontSize: 10, letterSpacing: 1.4 }}>
                  {s.toUpperCase()}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={{ height: 22 }} />
        <DottedDivider />
        <View style={{ height: 18 }} />
        <Eyebrow>NOTES</Eyebrow>
        <View style={{ height: 6 }} />
        <TextInput
          value={notes}
          onChangeText={setNotes}
          multiline
          placeholder="How you met. What's interesting."
          placeholderTextColor={colors.stone}
          style={[styles.input, styles.multiline, { color: colors.paper, borderColor: colors.ink2 }]}
        />
        <View style={{ height: 28 }} />
        <TouchableOpacity
          style={[styles.btn, { borderColor: colors.paper, opacity: name.trim() && !m.isPending ? 1 : 0.5 }]}
          onPress={() => m.mutate()}
          disabled={!name.trim() || m.isPending}
        >
          <Text style={{ color: colors.paper, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.6 }}>
            {m.isPending ? "SAVING…" : "ADD PROSPECT →"}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  input: {
    fontSize: 16,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  multiline: {
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    padding: 12,
    minHeight: 96,
    textAlignVertical: "top",
  },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1 },
  btn: { paddingVertical: 14, borderWidth: 1, alignItems: "center" },
});
