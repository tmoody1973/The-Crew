import React from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { HairlineDivider } from "@/components/HairlineDivider";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import { listBridgeRequests, type BridgeRequest } from "@workspace/api-client-react";

const STATUS_LABEL: Record<string, string> = {
  drafted: "DRAFTED",
  sent: "SENT",
  replied: "REPLIED ✓",
  no_reply: "NO REPLY",
  closed: "CLOSED",
};

export default function BridgesScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["bridge-requests"],
    queryFn: () => listBridgeRequests(),
  });

  const rows = (data ?? []) as BridgeRequest[];

  return (
    <>
      <Stack.Screen
        options={{
          title: "Bridges",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <View style={{ flex: 1, backgroundColor: colors.ink }}>
        <View style={styles.intro}>
          <Text style={[styles.body, { color: colors.paper }]}>
            Ask the friends you have for one intro at a time. Pick a contact, name a city, send.
          </Text>
        </View>
        <HairlineDivider />
        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.terracotta} />
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.center}>
            <Text style={[styles.emptyTitle, { color: colors.paper }]}>No asks yet.</Text>
            <Text style={[styles.emptyText, { color: colors.stone }]}>
              Open a friend in The Crew, then tap "WHO DO YOU KNOW IN…" to start a bridge.
            </Text>
            <TouchableOpacity
              style={[styles.emptyBtn, { borderColor: colors.paper }]}
              onPress={() => router.push("/(tabs)")}
            >
              <Text style={[styles.emptyBtnText, { color: colors.paper }]}>OPEN THE CREW →</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(b) => b.id.toString()}
            ItemSeparatorComponent={() => <HairlineDivider />}
            contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={refetch}
                tintColor={colors.terracotta}
              />
            }
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.row} onPress={() => router.push(`/grow/bridge/${item.id}`)}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: colors.paper }]}>
                    {item.contactName ?? `Contact #${item.contactId}`}
                  </Text>
                  <Text style={[styles.meta, { color: colors.stone }]}>
                    IN {item.city.toUpperCase()} · {STATUS_LABEL[item.status] ?? item.status.toUpperCase()}
                  </Text>
                  {item.messageText ? (
                    <Text style={[styles.preview, { color: colors.paper }]} numberOfLines={2}>
                      "{item.messageText}"
                    </Text>
                  ) : null}
                </View>
                <Text style={{ color: colors.stone, fontFamily: SERIF, fontSize: 18 }}>→</Text>
              </TouchableOpacity>
            )}
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: 22, paddingVertical: 18 },
  body: { fontSize: 15, fontFamily: SERIF_ITALIC, lineHeight: 22 },
  row: { flexDirection: "row", paddingHorizontal: 22, paddingVertical: 16, gap: 12, alignItems: "center" },
  name: { fontSize: 18, fontFamily: SERIF, letterSpacing: -0.2 },
  meta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 4 },
  preview: { fontSize: 13, fontFamily: SERIF_ITALIC, marginTop: 6, lineHeight: 18 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 40, gap: 12 },
  emptyTitle: { fontSize: 22, fontFamily: SERIF },
  emptyText: { fontSize: 13, fontFamily: SERIF_ITALIC, textAlign: "center", lineHeight: 19 },
  emptyBtn: { paddingHorizontal: 18, paddingVertical: 12, borderWidth: 1, marginTop: 8 },
  emptyBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
