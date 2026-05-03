import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
} from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import {
  listRegularsPractices,
  listRegularsCheckins,
  createRegularsCheckin,
  type RegularsPractice,
  type RegularsCheckin,
} from "@workspace/api-client-react";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function RegularDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const pid = parseInt(String(id));

  const [namesText, setNamesText] = useState("");
  const [note, setNote] = useState("");

  const { data: practices } = useQuery({
    queryKey: ["regulars"],
    queryFn: () => listRegularsPractices(),
  });
  const p = (practices ?? []).find((x: RegularsPractice) => x.id === pid);

  const { data: checkins, isLoading } = useQuery({
    queryKey: ["regulars-checkins", pid],
    queryFn: () => listRegularsCheckins(pid),
    enabled: !!pid,
  });

  const checkinM = useMutation({
    mutationFn: () =>
      createRegularsCheckin(pid, {
        namesRecognized: namesText
          ? namesText.split(",").map((s) => s.trim()).filter(Boolean)
          : undefined,
        note: note || undefined,
      }),
    onSuccess: (result) => {
      setNamesText("");
      setNote("");
      qc.invalidateQueries({ queryKey: ["regulars-checkins", pid] });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
      const created = result.candidateProspectsCreated.length;
      if (created > 0) {
        Alert.alert(
          "Recognized 3+ times",
          `${created} new prospect${created === 1 ? "" : "s"} added quietly.`,
        );
      }
    },
    onError: () => Alert.alert("Could not save"),
  });

  if (!p) {
    return (
      <View style={[{ flex: 1, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: p.venueName,
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.ink }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
      >
        <View style={styles.heroBlock}>
          <Text style={[styles.eyebrow, { color: colors.stone }]}>
            REGULARS · {DAYS[p.dayOfWeek].toUpperCase()} · {p.timeOfDay}
          </Text>
          <Text style={[styles.heroTitle, { color: colors.paper }]}>{p.venueName}</Text>
          {p.venueAddress ? (
            <Text style={[styles.address, { color: colors.stone }]}>{p.venueAddress}</Text>
          ) : null}
          <View style={{ height: 14 }} />
          <HairlineDivider />
        </View>

        <View style={styles.section}>
          <Eyebrow>LOG A SESSION</Eyebrow>
          <View style={{ height: 6 }} />
          <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 13, lineHeight: 19 }}>
            Names you recognized. Anyone seen 3 times becomes a prospect, automatically.
          </Text>
          <View style={{ height: 12 }} />
          <TextInput
            value={namesText}
            onChangeText={setNamesText}
            placeholder="Names (comma-separated)"
            placeholderTextColor={colors.stone}
            style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
          />
          <View style={{ height: 14 }} />
          <TextInput
            value={note}
            onChangeText={setNote}
            multiline
            placeholder="Optional note"
            placeholderTextColor={colors.stone}
            style={[styles.textarea, { color: colors.paper, borderColor: colors.ink2 }]}
          />
          <View style={{ height: 12 }} />
          <TouchableOpacity
            style={[styles.btn, { borderColor: colors.paper, opacity: checkinM.isPending ? 0.5 : 1 }]}
            onPress={() => checkinM.mutate()}
            disabled={checkinM.isPending}
          >
            <Text style={{ color: colors.paper, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.4 }}>
              {checkinM.isPending ? "SAVING…" : "I WAS THERE →"}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.section, { paddingTop: 28 }]}>
          <DottedDivider />
          <View style={{ height: 18 }} />
          <Eyebrow>HISTORY</Eyebrow>
          <View style={{ height: 8 }} />
          <HairlineDivider />
          {isLoading ? (
            <ActivityIndicator color={colors.terracotta} style={{ marginTop: 18 }} />
          ) : (checkins ?? []).length === 0 ? (
            <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 13, marginTop: 14 }}>
              No sessions yet.
            </Text>
          ) : (
            (checkins as RegularsCheckin[]).map((c) => (
              <View key={c.id} style={styles.checkinRow}>
                <Text style={{ color: colors.stone, fontFamily: INTER_SB, fontSize: 10, letterSpacing: 1.4, width: 90 }}>
                  {fmtDate(c.occurredAt).toUpperCase()}
                </Text>
                <View style={{ flex: 1 }}>
                  {c.namesRecognized && c.namesRecognized.length ? (
                    <Text style={{ color: colors.paper, fontFamily: SERIF, fontSize: 14 }}>
                      {c.namesRecognized.join(" · ")}
                    </Text>
                  ) : (
                    <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 13 }}>
                      no names noted
                    </Text>
                  )}
                  {c.note ? (
                    <Text style={{ color: colors.paper, fontFamily: SERIF_ITALIC, fontSize: 13, marginTop: 4 }}>
                      "{c.note}"
                    </Text>
                  ) : null}
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  heroBlock: { paddingHorizontal: 22, paddingTop: 22 },
  eyebrow: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  heroTitle: { fontSize: 28, fontFamily: SERIF, letterSpacing: -0.4, marginTop: 4 },
  address: { fontSize: 13, fontFamily: SERIF_ITALIC, marginTop: 4 },
  section: { paddingHorizontal: 22, paddingTop: 22 },
  input: {
    fontSize: 16,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  textarea: {
    fontFamily: SERIF,
    fontSize: 15,
    lineHeight: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    minHeight: 80,
    textAlignVertical: "top",
  },
  btn: { paddingVertical: 14, borderWidth: 1, alignItems: "center" },
  checkinRow: {
    flexDirection: "row",
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
});
