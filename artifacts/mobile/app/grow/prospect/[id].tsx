import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { Eyebrow } from "@/components/Eyebrow";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import {
  getProspect,
  updateProspect,
  deleteProspect,
  promoteProspect,
} from "@workspace/api-client-react";

const STATUS_LABEL: Record<string, string> = {
  audience: "AUDIENCE",
  prospect: "PROSPECT",
  first_hang_scheduled: "HANG SCHEDULED",
  promoted: "PROMOTED ✓",
  passed: "PASSED",
};

export default function ProspectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const pid = parseInt(String(id));

  const { data: p, isLoading } = useQuery({
    queryKey: ["prospect", id],
    queryFn: () => getProspect(pid),
    enabled: !!id,
  });

  const updateM = useMutation({
    mutationFn: (status: "first_hang_scheduled" | "passed" | "prospect") =>
      updateProspect(pid, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prospect", id] });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
    },
  });

  const promoteM = useMutation({
    mutationFn: (tier: "inner_5" | "sympathy_15" | "affinity_50") =>
      promoteProspect(pid, { tier }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["contacts"] });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
      Alert.alert("Promoted", `${result.contact.name} is now in your Crew.`, [
        { text: "Open contact", onPress: () => router.replace(`/contact/${result.contact.id}`) },
        { text: "Done", style: "cancel", onPress: () => router.back() },
      ]);
    },
    onError: () => Alert.alert("Could not promote"),
  });

  const deleteM = useMutation({
    mutationFn: () => deleteProspect(pid),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
      router.back();
    },
  });

  if (isLoading || !p) {
    return (
      <View style={[styles.center, { flex: 1, backgroundColor: colors.ink }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  const handlePromote = () =>
    Alert.alert(
      "Promote to Crew?",
      `Where in your circle does ${p.name} fit? Most new friends start at Affinity (50). You can move them later.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Inner (5)", onPress: () => promoteM.mutate("inner_5") },
        { text: "Sympathy (15)", onPress: () => promoteM.mutate("sympathy_15") },
        { text: "Affinity (50)", onPress: () => promoteM.mutate("affinity_50") },
      ],
    );

  const handleMarkScheduled = () => {
    updateM.mutate("first_hang_scheduled", {
      onSuccess: () => {
        Alert.alert(
          "Scheduled.",
          "After the hang, come back to promote them into your Crew.",
          [
            { text: "Got it", style: "cancel" },
            { text: "Promote now", onPress: handlePromote },
          ],
        );
      },
    });
  };

  const handlePass = () =>
    Alert.alert("Mark as passed?", "It's okay. Most prospects don't become friends.", [
      { text: "Cancel", style: "cancel" },
      { text: "Pass", style: "destructive", onPress: () => updateM.mutate("passed") },
    ]);

  const handleDelete = () =>
    Alert.alert("Delete prospect?", "This is permanent.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteM.mutate() },
    ]);

  return (
    <>
      <Stack.Screen
        options={{
          title: p.name,
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          headerRight: () => (
            <TouchableOpacity onPress={handleDelete}>
              <Text style={{ color: colors.stone, fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4, marginRight: 4 }}>
                DELETE
              </Text>
            </TouchableOpacity>
          ),
        }}
      />
      <ScrollView style={{ flex: 1, backgroundColor: colors.ink }} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <View style={styles.heroBlock}>
          <Text style={[styles.eyebrow, { color: colors.stone }]}>
            {STATUS_LABEL[p.status] ?? p.status.toUpperCase()} · {p.source.toUpperCase()}
            {p.bridgeContactName ? ` via ${p.bridgeContactName}` : ""}
          </Text>
          <Text style={[styles.heroTitle, { color: colors.paper }]}>{p.name}</Text>
          {p.city ? (
            <Text style={[styles.city, { color: colors.stone }]}>{p.city}</Text>
          ) : null}
          <View style={{ height: 14 }} />
          <HairlineDivider />
        </View>

        {p.notes ? (
          <Section title="NOTES">
            <Text style={[styles.body, { color: colors.paper }]}>{p.notes}</Text>
          </Section>
        ) : null}

        {p.email || p.phone ? (
          <Section title="REACH">
            {p.email ? <Text style={[styles.body, { color: colors.paper }]}>{p.email}</Text> : null}
            {p.phone ? <Text style={[styles.body, { color: colors.paper }]}>{p.phone}</Text> : null}
          </Section>
        ) : null}

        <View style={[styles.section, { paddingTop: 28 }]}>
          <DottedDivider />
          <View style={{ height: 18 }} />
          <Eyebrow>NEXT STEP</Eyebrow>
          <View style={{ height: 12 }} />

          {p.status !== "promoted" && p.status !== "passed" ? (
            <>
              <TouchableOpacity
                style={[styles.btn, { borderColor: colors.paper }]}
                onPress={handlePromote}
                disabled={promoteM.isPending}
              >
                <Text style={[styles.btnText, { color: colors.paper }]}>
                  {promoteM.isPending ? "PROMOTING…" : "PROMOTE TO CREW →"}
                </Text>
              </TouchableOpacity>
              <View style={{ height: 8 }} />
              {p.status !== "first_hang_scheduled" ? (
                <TouchableOpacity
                  style={[styles.btn, { borderColor: colors.ink2 }]}
                  onPress={handleMarkScheduled}
                >
                  <Text style={[styles.btnText, { color: colors.paper }]}>MARK FIRST HANG SCHEDULED</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.btn, { borderColor: colors.ink2 }]}
                  onPress={() => updateM.mutate("prospect")}
                >
                  <Text style={[styles.btnText, { color: colors.paper }]}>UNMARK SCHEDULED</Text>
                </TouchableOpacity>
              )}
              <View style={{ height: 8 }} />
              <TouchableOpacity style={[styles.btn, { borderColor: colors.ink2 }]} onPress={handlePass}>
                <Text style={[styles.btnText, { color: colors.stone }]}>NOT THIS ONE</Text>
              </TouchableOpacity>
            </>
          ) : (
            <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 14 }}>
              {p.status === "promoted" ? "Already in your Crew." : "Marked passed."}
            </Text>
          )}
        </View>
      </ScrollView>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Eyebrow>{title}</Eyebrow>
      <View style={{ height: 8 }} />
      <HairlineDivider />
      <View style={{ height: 10 }} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  heroBlock: { paddingHorizontal: 22, paddingTop: 22 },
  eyebrow: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  heroTitle: { fontSize: 30, fontFamily: SERIF, letterSpacing: -0.4, marginTop: 4 },
  city: { fontSize: 13, fontFamily: SERIF_ITALIC, marginTop: 4 },
  section: { paddingHorizontal: 22, paddingTop: 22 },
  body: { fontSize: 15, fontFamily: SERIF, lineHeight: 22 },
  btn: { paddingVertical: 14, borderWidth: 1, alignItems: "center" },
  btnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
});
