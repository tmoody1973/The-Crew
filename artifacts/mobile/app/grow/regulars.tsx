import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Modal,
  ScrollView,
} from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import {
  listRegularsPractices,
  createRegularsPractice,
  deleteRegularsPractice,
  type RegularsPractice,
} from "@workspace/api-client-react";
import { scheduleRegularsReminder, cancelRegularsReminder } from "@/lib/regularsReminders";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function RegularsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["regulars"],
    queryFn: () => listRegularsPractices(),
  });

  const rows = (data ?? []) as RegularsPractice[];

  const deleteM = useMutation({
    mutationFn: async (id: number) => {
      await cancelRegularsReminder(id);
      return deleteRegularsPractice(id);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["regulars"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
    },
  });

  return (
    <>
      <Stack.Screen
        options={{
          title: "Regulars",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          headerRight: () => (
            <TouchableOpacity onPress={() => setShowAdd(true)}>
              <Text style={{ color: colors.paper, fontSize: 22, fontFamily: SERIF, marginRight: 4 }}>+</Text>
            </TouchableOpacity>
          ),
        }}
      />
      <View style={{ flex: 1, backgroundColor: colors.ink }}>
        <View style={styles.intro}>
          <Text style={[styles.body, { color: colors.paper }]}>
            Pick one place. Same day. Same time. Show up. Names will start to repeat.
          </Text>
        </View>
        <HairlineDivider />
        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.terracotta} />
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.center}>
            <Text style={[styles.emptyTitle, { color: colors.paper }]}>No regulars yet.</Text>
            <Text style={[styles.emptyText, { color: colors.stone }]}>
              The cafe on Tuesday morning. The pickup soccer league. The library. Pick one.
            </Text>
            <TouchableOpacity
              style={[styles.emptyBtn, { borderColor: colors.paper }]}
              onPress={() => setShowAdd(true)}
            >
              <Text style={[styles.emptyBtnText, { color: colors.paper }]}>ADD A PLACE →</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(p) => p.id.toString()}
            ItemSeparatorComponent={() => <HairlineDivider />}
            contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
            refreshControl={
              <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.terracotta} />
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.row}
                onPress={() => router.push(`/grow/regular/${item.id}`)}
                onLongPress={() =>
                  Alert.alert("Remove?", item.venueName, [
                    { text: "Cancel", style: "cancel" },
                    { text: "Remove", style: "destructive", onPress: () => deleteM.mutate(item.id) },
                  ])
                }
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: colors.paper }]}>{item.venueName}</Text>
                  <Text style={[styles.meta, { color: colors.stone }]}>
                    {DAYS[item.dayOfWeek].toUpperCase()} · {item.timeOfDay}
                    {item.venueAddress ? ` · ${item.venueAddress}` : ""}
                  </Text>
                </View>
                <Text style={{ color: colors.stone, fontFamily: SERIF, fontSize: 18 }}>→</Text>
              </TouchableOpacity>
            )}
          />
        )}
      </View>

      <AddPracticeModal visible={showAdd} onClose={() => setShowAdd(false)} />
    </>
  );
}

function AddPracticeModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const qc = useQueryClient();
  const [venue, setVenue] = useState("");
  const [address, setAddress] = useState("");
  const [day, setDay] = useState(2);
  const [time, setTime] = useState("18:00");

  const m = useMutation({
    mutationFn: () =>
      createRegularsPractice({
        venueName: venue,
        venueAddress: address || undefined,
        dayOfWeek: day,
        timeOfDay: time,
      }),
    onSuccess: async (created) => {
      qc.invalidateQueries({ queryKey: ["regulars"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
      // Schedule a quiet weekly local reminder ~30 min before the session.
      await scheduleRegularsReminder({
        practiceId: created.id,
        venueName: created.venueName,
        dayOfWeek: created.dayOfWeek,
        timeOfDay: created.timeOfDay,
      });
      setVenue("");
      setAddress("");
      onClose();
    },
    onError: () => Alert.alert("Could not save"),
  });

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.ink }}>
        <View style={styles.modalHeader}>
          <TouchableOpacity onPress={onClose}>
            <Text style={{ color: colors.stone, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.4 }}>CANCEL</Text>
          </TouchableOpacity>
          <Text style={{ color: colors.paper, fontFamily: SERIF, fontSize: 17 }}>New Regular</Text>
          <View style={{ width: 50 }} />
        </View>
        <HairlineDivider />
        <ScrollView contentContainerStyle={{ padding: 22 }}>
          <Eyebrow>VENUE</Eyebrow>
          <View style={{ height: 6 }} />
          <TextInput
            value={venue}
            onChangeText={setVenue}
            placeholder="e.g. Mañana Coffee, the climbing gym…"
            placeholderTextColor={colors.stone}
            style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
          />
          <View style={{ height: 18 }} />
          <Eyebrow>ADDRESS / NEIGHBORHOOD</Eyebrow>
          <View style={{ height: 6 }} />
          <TextInput
            value={address}
            onChangeText={setAddress}
            placeholder="optional"
            placeholderTextColor={colors.stone}
            style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
          />
          <View style={{ height: 22 }} />
          <DottedDivider />
          <View style={{ height: 18 }} />
          <Eyebrow>DAY</Eyebrow>
          <View style={{ height: 8 }} />
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {DAYS.map((d, i) => {
              const active = day === i;
              return (
                <TouchableOpacity
                  key={d}
                  onPress={() => setDay(i)}
                  style={[styles.chip, { borderColor: active ? colors.paper : colors.ink2, paddingHorizontal: 14 }]}
                >
                  <Text style={{ color: active ? colors.paper : colors.stone, fontFamily: INTER_SB, fontSize: 10, letterSpacing: 1.4 }}>
                    {d.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={{ height: 18 }} />
          <Eyebrow>TIME (24H)</Eyebrow>
          <View style={{ height: 6 }} />
          <TextInput
            value={time}
            onChangeText={setTime}
            placeholder="HH:MM"
            placeholderTextColor={colors.stone}
            style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
          />
          <View style={{ height: 28 }} />
          <TouchableOpacity
            style={[styles.btn, { borderColor: colors.paper, opacity: venue.trim() && !m.isPending ? 1 : 0.5 }]}
            onPress={() => m.mutate()}
            disabled={!venue.trim() || m.isPending}
          >
            <Text style={{ color: colors.paper, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.6 }}>
              {m.isPending ? "SAVING…" : "ADD →"}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: 22, paddingVertical: 18 },
  body: { fontSize: 15, fontFamily: SERIF_ITALIC, lineHeight: 22 },
  row: { flexDirection: "row", paddingHorizontal: 22, paddingVertical: 16, gap: 12, alignItems: "center" },
  name: { fontSize: 18, fontFamily: SERIF, letterSpacing: -0.2 },
  meta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 4 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 40, gap: 12 },
  emptyTitle: { fontSize: 22, fontFamily: SERIF },
  emptyText: { fontSize: 13, fontFamily: SERIF_ITALIC, textAlign: "center", lineHeight: 19 },
  emptyBtn: { paddingHorizontal: 18, paddingVertical: 12, borderWidth: 1, marginTop: 8 },
  emptyBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 14,
  },
  input: {
    fontSize: 16,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1 },
  btn: { paddingVertical: 14, borderWidth: 1, alignItems: "center" },
});
