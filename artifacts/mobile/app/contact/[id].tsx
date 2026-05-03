import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Linking,
  Platform,
  ActivityIndicator,
  Modal,
  TextInput,
  KeyboardAvoidingView,
} from "react-native";
import { useLocalSearchParams, useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import * as SMS from "expo-sms";

import { useColors } from "@/hooks/useColors";
import { HallHoursRuler } from "@/components/HallHoursRuler";
import { MonogramTile } from "@/components/MonogramTile";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { PrintHeader } from "@/components/PrintHeader";
import { SERIF, SERIF_ITALIC, INTER_SB, INTER_MED } from "@/constants/fonts";
import {
  getContact,
  deleteContact,
  listContactLogs,
  createBridgeRequest,
  getGrowState,
  type HangLog,
} from "@workspace/api-client-react";
import { useAppContext } from "@/context/AppContext";

function formatLogDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }).toUpperCase();
}

const TIER_LABELS: Record<string, string> = {
  inner_5: "INNER 5",
  sympathy_15: "SYMPATHY 15",
  affinity_50: "AFFINITY 50",
  unranked: "UNRANKED",
};

export default function ContactDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { user } = useAppContext();

  const { data: growState } = useQuery({
    queryKey: ["grow-state"],
    queryFn: () => getGrowState(),
    enabled: !!user?.growEnabled,
  });

  const bridgeMutation = useMutation({
    mutationFn: (city: string) =>
      createBridgeRequest({ contactId: parseInt(id), city, autoDraft: true }),
    onSuccess: (b) => {
      queryClient.invalidateQueries({ queryKey: ["bridge-requests"] });
      queryClient.invalidateQueries({ queryKey: ["grow-dashboard"] });
      router.push(`/grow/bridge/${b.id}`);
    },
    onError: () => Alert.alert("Could not start bridge"),
  });

  const [bridgeModalOpen, setBridgeModalOpen] = useState(false);
  const [bridgeCity, setBridgeCity] = useState("");
  const handleAskBridge = () => {
    setBridgeCity(growState?.growCity ?? "");
    setBridgeModalOpen(true);
  };

  const { data: contact, isLoading } = useQuery({
    queryKey: ["contact", id],
    queryFn: () => getContact(parseInt(id)),
    enabled: !!id,
  });

  const { data: logs } = useQuery({
    queryKey: ["contact-logs", id],
    queryFn: () => listContactLogs(parseInt(id)),
    enabled: !!id,
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteContact(parseInt(id)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      router.back();
    },
  });

  const handleDelete = () => {
    Alert.alert("Remove contact", `Remove ${contact?.name} from your crew?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => deleteMutation.mutate() },
    ]);
  };

  const handleCall = () => {
    if (contact?.phone) Linking.openURL(`tel:${contact.phone}`);
  };

  const handleSMS = async () => {
    if (!contact?.phone) return;
    if (Platform.OS !== "web") {
      try {
        const available = await SMS.isAvailableAsync();
        if (available) {
          await SMS.sendSMSAsync([contact.phone], "");
          return;
        }
      } catch {
        // fall through
      }
    }
    try {
      await Linking.openURL(`sms:${contact.phone}`);
    } catch {
      Alert.alert("Could not open", "Your device couldn't open the messaging app.");
    }
  };

  const handlePlanHang = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({ pathname: "/hang/new", params: { contactId: contact?.id } });
  };

  if (isLoading || !contact) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  const lastName = contact.name.split(" ").slice(-1)[0] ?? contact.name;
  const heroTitle = `${contact.name.split(" ")[0]} / ${lastName}.`;
  const daysSince = contact.daysSinceLastHang;

  return (
    <>
      <Stack.Screen
        options={{
          title: contact.name,
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          headerRight: () => (
            <View style={{ flexDirection: "row", gap: 16, marginRight: 4 }}>
              <TouchableOpacity onPress={() => router.push(`/contact/${id}/edit`)}>
                <Text style={[styles.headerLink, { color: colors.terracotta }]}>EDIT</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleDelete}>
                <Text style={[styles.headerLink, { color: colors.stone }]}>DELETE</Text>
              </TouchableOpacity>
            </View>
          ),
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor: colors.ink }]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroBlock}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <MonogramTile name={contact.name} photoUrl={contact.photoUrl ?? undefined} showPhoto size={64} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrowName, { color: colors.stone }]}>
                {TIER_LABELS[contact.tier] ?? "UNRANKED"}
                {contact.locality === "diaspora" ? " · DIASPORA" : ""}
                {contact.city ? ` · ${contact.city.toUpperCase()}` : ""}
              </Text>
              <Text style={[styles.heroTitle, { color: colors.paper }]}>{heroTitle}</Text>
            </View>
          </View>
          <View style={{ height: 14 }} />
          <HairlineDivider />
        </View>

        <View style={styles.section}>
          <Eyebrow>HALL HOURS</Eyebrow>
          <View style={{ height: 10 }} />
          <HallHoursRuler hours={contact.totalHallHours} showLabel />
          {daysSince != null && (
            <Text style={[styles.lastHang, { color: colors.stone }]}>
              Last hang · {daysSince} days ago
            </Text>
          )}
          <View style={{ height: 14 }} />
          <DottedDivider />
        </View>

        <View style={styles.actionRow}>
          {contact.phone && (
            <>
              <TouchableOpacity
                style={[styles.actionBtn, { borderColor: colors.ink2 }]}
                onPress={handleSMS}
              >
                <Text style={[styles.actionLabel, { color: colors.paper }]}>MESSAGE</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { borderColor: colors.ink2 }]}
                onPress={handleCall}
              >
                <Text style={[styles.actionLabel, { color: colors.paper }]}>CALL</Text>
              </TouchableOpacity>
            </>
          )}
          <TouchableOpacity
            style={[styles.actionBtn, { borderColor: colors.terracotta }]}
            onPress={handlePlanHang}
          >
            <Text style={[styles.actionLabel, { color: colors.terracotta }]}>PLAN HANG →</Text>
          </TouchableOpacity>
        </View>

        {user?.growEnabled && (
          <View style={[styles.actionRow, { paddingTop: 8 }]}>
            <TouchableOpacity
              style={[styles.actionBtn, { borderColor: colors.paper, flex: 1 }]}
              onPress={handleAskBridge}
              disabled={bridgeMutation.isPending}
            >
              <Text style={[styles.actionLabel, { color: colors.paper }]}>
                {bridgeMutation.isPending
                  ? "DRAFTING…"
                  : `WHO DO YOU KNOW IN ${(growState?.growCity ?? "…").toUpperCase()}? →`}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {contact.familyNotes && (
          <Section title="FAMILY">
            <Text style={[styles.bodyText, { color: colors.paper }]}>{contact.familyNotes}</Text>
          </Section>
        )}

        {contact.obsessions && contact.obsessions.length > 0 && (
          <Section title="OBSESSIONS">
            <Text style={[styles.bodyText, { color: colors.paper }]}>
              {contact.obsessions.join(" · ")}
            </Text>
          </Section>
        )}

        {contact.notes && (
          <Section title="NOTES">
            <Text style={[styles.bodyText, { color: colors.paper }]}>{contact.notes}</Text>
          </Section>
        )}

        {contact.howWeMet && (
          <Section title="HOW WE MET">
            <Text style={[styles.bodyText, { color: colors.paper }]}>{contact.howWeMet}</Text>
          </Section>
        )}

        {logs && logs.length > 0 && (
          <View style={{ paddingTop: 22 }}>
            <View style={{ paddingHorizontal: 22 }}>
              <Eyebrow>HANG HISTORY</Eyebrow>
              <View style={{ height: 8 }} />
              <HairlineDivider />
            </View>
            {logs.map((log: HangLog) => (
              <View key={log.id}>
                <View style={styles.logRow}>
                  <Text style={[styles.logDate, { color: colors.stone }]}>
                    {formatLogDate(log.occurredAt)}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.logTitle, { color: colors.paper }]}>
                      {log.placeName || "Hang"}
                    </Text>
                    <Text style={[styles.logMeta, { color: colors.stone }]}>
                      {(log.durationMinutes / 60).toFixed(1)}H
                    </Text>
                    {log.activityDescription ? (
                      <Text style={[styles.logNote, { color: colors.paper }]} numberOfLines={2}>
                        "{log.activityDescription}"
                      </Text>
                    ) : null}
                  </View>
                </View>
                <HairlineDivider />
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal
        visible={bridgeModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setBridgeModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.ink, borderColor: colors.ink2 }]}>
            <Eyebrow>WHO DO YOU KNOW IN…</Eyebrow>
            <View style={{ height: 8 }} />
            <Text style={{ color: colors.paper, fontFamily: SERIF_ITALIC, fontSize: 14, lineHeight: 20 }}>
              Name the city you're trying to grow in. We'll draft a short ask.
            </Text>
            <View style={{ height: 14 }} />
            <TextInput
              value={bridgeCity}
              onChangeText={setBridgeCity}
              placeholder="city"
              placeholderTextColor={colors.stone}
              autoFocus
              style={{
                color: colors.paper,
                fontFamily: SERIF,
                fontSize: 18,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: colors.ink2,
                paddingVertical: 8,
              }}
            />
            <View style={{ height: 18 }} />
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 18 }}>
              <TouchableOpacity onPress={() => setBridgeModalOpen(false)}>
                <Text style={{ color: colors.stone, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.4 }}>
                  CANCEL
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  const c = bridgeCity.trim();
                  if (!c) return;
                  setBridgeModalOpen(false);
                  bridgeMutation.mutate(c);
                }}
                disabled={!bridgeCity.trim() || bridgeMutation.isPending}
              >
                <Text
                  style={{
                    color: bridgeCity.trim() ? colors.terracotta : colors.stone,
                    fontFamily: INTER_SB,
                    fontSize: 11,
                    letterSpacing: 1.4,
                  }}
                >
                  DRAFT →
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  headerLink: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  heroBlock: { paddingHorizontal: 22, paddingTop: 22 },
  eyebrowName: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  heroTitle: { fontSize: 30, fontFamily: SERIF, letterSpacing: -0.5, marginTop: 4 },
  section: { paddingHorizontal: 22, paddingTop: 22 },
  bodyText: { fontSize: 15, fontFamily: SERIF, lineHeight: 22 },
  lastHang: { fontSize: 11, fontFamily: SERIF, fontStyle: "italic", marginTop: 8 },
  actionRow: {
    flexDirection: "row",
    paddingHorizontal: 22,
    paddingTop: 18,
    gap: 8,
  },
  actionBtn: { flex: 1, paddingVertical: 14, borderWidth: 1, alignItems: "center" },
  actionLabel: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  logRow: {
    flexDirection: "row",
    paddingHorizontal: 22,
    paddingVertical: 14,
    gap: 14,
  },
  logDate: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, width: 90 },
  logTitle: { fontSize: 15, fontFamily: SERIF, letterSpacing: -0.2 },
  logMeta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 2 },
  logNote: { fontSize: 13, fontFamily: SERIF, fontStyle: "italic", marginTop: 6, lineHeight: 19 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
  },
});
