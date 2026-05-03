import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
  Alert,
  TextInput,
  Platform,
  ActivityIndicator,
} from "react-native";
import { useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { Eyebrow } from "@/components/Eyebrow";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import {
  listTrips,
  createTrip,
  deleteTrip,
  listTripCandidates,
  type Trip,
  type Contact,
} from "@workspace/api-client-react";

function todayISO(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

export default function TripsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const { data: trips, isLoading } = useQuery({
    queryKey: ["trips"],
    queryFn: () => listTrips(),
  });

  const [newOpen, setNewOpen] = useState(false);
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [country, setCountry] = useState("");
  const [start, setStart] = useState(todayISO());
  const [end, setEnd] = useState(todayISO(3));
  const [radius, setRadius] = useState("50");

  const createMutation = useMutation({
    mutationFn: () => {
      const r = parseInt(radius, 10);
      return createTrip({
        destinationCity: city.trim(),
        destinationRegion: region.trim() || undefined,
        destinationCountry: country.trim() || undefined,
        radiusMi: Number.isFinite(r) && r > 0 ? r : 50,
        startDate: start,
        endDate: end,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["trips"] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setNewOpen(false);
      setCity("");
      setRegion("");
      setCountry("");
      setRadius("50");
    },
    onError: () => Alert.alert("Could not save trip"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteTrip(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["trips"] }),
  });

  return (
    <>
      <Stack.Screen
        options={{
          title: "Travel",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          headerRight: () => (
            <TouchableOpacity onPress={() => setNewOpen(true)} testID="new-trip-btn">
              <Text style={[styles.headerLink, { color: colors.terracotta }]}>+ NEW</Text>
            </TouchableOpacity>
          ),
        }}
      />
      <ScrollView
        style={[styles.container, { backgroundColor: colors.ink }]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40, paddingTop: 22 }}
      >
        <View style={styles.section}>
          <Eyebrow>UPCOMING TRAVEL</Eyebrow>
          <View style={{ height: 4 }} />
          <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 13 }}>
            Tell us where you're going and we'll surface your friends in town.
          </Text>
          <View style={{ height: 12 }} />
          <HairlineDivider />
        </View>

        {isLoading ? (
          <View style={{ padding: 36, alignItems: "center" }}>
            <ActivityIndicator color={colors.terracotta} />
          </View>
        ) : !trips || trips.length === 0 ? (
          <View style={{ padding: 32 }}>
            <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 14, textAlign: "center" }}>
              No trips planned. Tap + NEW to add one.
            </Text>
          </View>
        ) : (
          trips.map((t) => <TripCard key={t.id} trip={t} onOpen={(id) => router.push(`/contact/${id}`)} onDelete={() => deleteMutation.mutate(t.id)} />)
        )}
      </ScrollView>

      {newOpen && (
        <View style={styles.modalBackdrop} pointerEvents="auto">
          <View style={[styles.modalCard, { backgroundColor: colors.ink, borderColor: colors.ink2 }]}>
            <Eyebrow>NEW TRIP</Eyebrow>
            <View style={{ height: 12 }} />
            <Eyebrow>CITY *</Eyebrow>
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder="Tokyo"
              placeholderTextColor={colors.stone}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              testID="trip-city-input"
            />
            <View style={{ height: 8 }} />
            <Eyebrow>REGION</Eyebrow>
            <TextInput
              value={region}
              onChangeText={setRegion}
              placeholder="(state / prefecture)"
              placeholderTextColor={colors.stone}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
            />
            <View style={{ height: 8 }} />
            <Eyebrow>COUNTRY</Eyebrow>
            <TextInput
              value={country}
              onChangeText={setCountry}
              placeholder="JP"
              placeholderTextColor={colors.stone}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
            />
            <View style={{ height: 8 }} />
            <Eyebrow>FROM (YYYY-MM-DD) *</Eyebrow>
            <TextInput
              value={start}
              onChangeText={setStart}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
            />
            <View style={{ height: 8 }} />
            <Eyebrow>TO (YYYY-MM-DD) *</Eyebrow>
            <TextInput
              value={end}
              onChangeText={setEnd}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
            />
            <View style={{ height: 8 }} />
            <Eyebrow>MATCH RADIUS (MI)</Eyebrow>
            <TextInput
              value={radius}
              onChangeText={(t) => setRadius(t.replace(/[^0-9]/g, ""))}
              keyboardType="number-pad"
              placeholder="50"
              placeholderTextColor={colors.stone}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              testID="trip-radius-input"
            />
            <View style={{ height: 18 }} />
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 18 }}>
              <TouchableOpacity onPress={() => setNewOpen(false)}>
                <Text style={[styles.headerLink, { color: colors.stone }]}>CANCEL</Text>
              </TouchableOpacity>
              <Pressable
                onPress={() => {
                  if (!city.trim()) {
                    if (Platform.OS === "web" && typeof window !== "undefined") {
                      window.alert("City required");
                    } else {
                      Alert.alert("City required");
                    }
                    return;
                  }
                  createMutation.mutate();
                }}
                disabled={createMutation.isPending}
                testID="trip-save-btn"
                style={{ paddingVertical: 6, paddingHorizontal: 6 }}
              >
                <Text style={[styles.headerLink, { color: colors.terracotta }]}>
                  {createMutation.isPending ? "SAVING…" : "SAVE →"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </>
  );
}

function TripCard({ trip, onOpen, onDelete }: { trip: Trip; onOpen: (id: number) => void; onDelete: () => void }) {
  const colors = useColors();
  const router = useRouter();
  const { data: candidates } = useQuery({
    queryKey: ["trip-candidates", trip.id],
    queryFn: () => listTripCandidates(trip.id),
  });

  return (
    <View style={styles.section}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
        <Text style={{ color: colors.paper, fontFamily: SERIF, fontSize: 22, letterSpacing: -0.4 }}>
          {trip.destinationCity}
          {trip.destinationCountry ? `, ${trip.destinationCountry}` : ""}
        </Text>
        <TouchableOpacity onPress={onDelete}>
          <Text style={[styles.headerLink, { color: colors.stone }]}>END</Text>
        </TouchableOpacity>
      </View>
      <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 12, marginTop: 4 }}>
        {trip.startDate} → {trip.endDate}
      </Text>
      <View style={{ height: 12 }} />
      <DottedDivider />
      <View style={{ height: 10 }} />
      <Eyebrow>WHO'S THERE ({candidates?.length ?? 0})</Eyebrow>
      <View style={{ height: 8 }} />
      {candidates && candidates.length > 0 ? (
        candidates.map((c: Contact) => (
          <View
            key={c.id}
            style={{ paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.ink2, flexDirection: "row", alignItems: "center" }}
          >
            <TouchableOpacity onPress={() => onOpen(c.id)} style={{ flex: 1 }}>
              <Text style={{ color: colors.paper, fontFamily: SERIF, fontSize: 16 }}>{c.name}</Text>
              <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 11, marginTop: 2 }}>
                {[c.city, c.region, c.country].filter(Boolean).join(" · ") || "—"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() =>
                router.push(`/hang/new?contactId=${c.id}&start=${trip.startDate}&end=${trip.endDate}`)
              }
              testID={`plan-hang-${c.id}`}
              hitSlop={8}
            >
              <Text style={[styles.headerLink, { color: colors.terracotta }]}>PLAN HANG →</Text>
            </TouchableOpacity>
          </View>
        ))
      ) : (
        <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 13 }}>
          No contacts in {trip.destinationCity} yet. Add city/country on contacts to see matches.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  section: { paddingHorizontal: 22, paddingBottom: 22 },
  headerLink: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4 },
  input: {
    fontSize: 15,
    fontFamily: SERIF,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
  },
  modalBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    zIndex: 100,
  },
  modalCard: {
    width: "100%",
    maxWidth: 460,
    maxHeight: "90%",
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
  },
});
