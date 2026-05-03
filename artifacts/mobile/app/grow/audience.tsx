import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
  ScrollView,
  TextInput,
  Alert,
  Platform,
} from "react-native";
import { Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import {
  listAudienceContacts,
  importAudienceContacts,
  promoteAudienceContact,
  type AudienceContact,
} from "@workspace/api-client-react";

const KIND_LABEL: Record<string, string> = {
  newsletter: "NEWSLETTER",
  radio: "RADIO",
  podcast: "PODCAST",
  other: "OTHER",
};

// Tiny CSV parser (handles quoted fields, commas inside quotes)
function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else { inQuotes = false; }
      } else field += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ",") { cur.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (field !== "" || cur.length) { cur.push(field); rows.push(cur); cur = []; field = ""; }
        if (c === "\r" && text[i + 1] === "\n") i++;
      } else field += c;
    }
  }
  if (field !== "" || cur.length) { cur.push(field); rows.push(cur); }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

export default function AudienceScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [showImport, setShowImport] = useState(false);

  const [cityFilter, setCityFilter] = useState("");
  const [sort, setSort] = useState<"imported" | "recent">("imported");

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["audience", cityFilter, sort],
    queryFn: () =>
      listAudienceContacts({
        city: cityFilter || undefined,
        sort,
      }),
  });

  const rows = (data ?? []) as AudienceContact[];

  const promoteM = useMutation({
    mutationFn: (id: number) => promoteAudienceContact(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["audience"] });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
      Alert.alert("Added to prospects");
    },
    onError: () => Alert.alert("Could not promote"),
  });

  const promoteToContactM = useMutation({
    mutationFn: (id: number) =>
      promoteAudienceContact(id, { toContact: true, tier: "affinity_50" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["audience"] });
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["contacts"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
      Alert.alert(
        "Added to contacts",
        "They're in your Affinity 50. You can re-tier them anytime.",
      );
    },
    onError: () => Alert.alert("Could not promote"),
  });

  return (
    <>
      <Stack.Screen
        options={{
          title: "Audience",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
          headerRight: () => (
            <TouchableOpacity onPress={() => setShowImport(true)}>
              <Text style={{ color: colors.paper, fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.4, marginRight: 4 }}>
                IMPORT
              </Text>
            </TouchableOpacity>
          ),
        }}
      />
      <View style={{ flex: 1, backgroundColor: colors.ink }}>
        <View style={styles.intro}>
          <Text style={[styles.body, { color: colors.paper }]}>
            People who already know your work. Not friends — yet. Promote anyone who replied like one.
          </Text>
        </View>
        <View style={styles.filterBar}>
          <TextInput
            value={cityFilter}
            onChangeText={setCityFilter}
            placeholder="Filter by city"
            placeholderTextColor={colors.stone}
            style={[styles.filterInput, { color: colors.paper, borderBottomColor: colors.ink2 }]}
          />
          <TouchableOpacity
            onPress={() => setSort(sort === "recent" ? "imported" : "recent")}
            style={[styles.sortBtn, { borderColor: colors.ink2 }]}
          >
            <Text style={{ color: colors.paper, fontFamily: INTER_SB, fontSize: 10, letterSpacing: 1.4 }}>
              {sort === "recent" ? "↓ RECENT" : "↓ IMPORTED"}
            </Text>
          </TouchableOpacity>
        </View>
        <HairlineDivider />
        {isLoading ? (
          <View style={styles.center}><ActivityIndicator color={colors.terracotta} /></View>
        ) : rows.length === 0 ? (
          <View style={styles.center}>
            <Text style={[styles.emptyTitle, { color: colors.paper }]}>Nothing imported yet.</Text>
            <Text style={[styles.emptyText, { color: colors.stone }]}>
              Paste a CSV from your newsletter or your radio show producer. We never email anyone — this is your private file.
            </Text>
            <TouchableOpacity style={[styles.emptyBtn, { borderColor: colors.paper }]} onPress={() => setShowImport(true)}>
              <Text style={[styles.emptyBtnText, { color: colors.paper }]}>IMPORT CSV →</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(a) => a.id.toString()}
            ItemSeparatorComponent={() => <HairlineDivider />}
            contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
            refreshControl={
              <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.terracotta} />
            }
            renderItem={({ item }) => (
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: colors.paper }]}>
                    {item.name ?? item.email ?? "Unnamed"}
                  </Text>
                  <Text style={[styles.meta, { color: colors.stone }]}>
                    {KIND_LABEL[item.kind] ?? item.kind.toUpperCase()}
                    {item.email ? ` · ${item.email}` : ""}
                    {item.city ? ` · ${item.city}` : ""}
                  </Text>
                  {item.note ? (
                    <Text style={[styles.note, { color: colors.paper }]} numberOfLines={2}>"{item.note}"</Text>
                  ) : null}
                </View>
                {item.promotedToProspectId ? (
                  <Text style={{ color: colors.stone, fontFamily: INTER_SB, fontSize: 10, letterSpacing: 1.4 }}>
                    PROMOTED ✓
                  </Text>
                ) : (
                  <View style={{ gap: 6, alignItems: "flex-end" }}>
                    <TouchableOpacity
                      onPress={() => promoteM.mutate(item.id)}
                      style={[styles.smallBtn, { borderColor: colors.paper }]}
                    >
                      <Text style={{ color: colors.paper, fontFamily: INTER_SB, fontSize: 10, letterSpacing: 1.4 }}>
                        → PROSPECT
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() =>
                        Alert.alert(
                          "Skip the dating phase?",
                          "Add directly to your contacts (Affinity 50). Use this when you already know they'd be a friend.",
                          [
                            { text: "Cancel", style: "cancel" },
                            {
                              text: "Add as contact",
                              onPress: () => promoteToContactM.mutate(item.id),
                            },
                          ],
                        )
                      }
                      style={[styles.smallBtn, { borderColor: colors.terracotta }]}
                    >
                      <Text style={{ color: colors.terracotta, fontFamily: INTER_SB, fontSize: 10, letterSpacing: 1.4 }}>
                        → CONTACT
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}
          />
        )}
      </View>

      <ImportModal visible={showImport} onClose={() => setShowImport(false)} />
    </>
  );
}

function ImportModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const qc = useQueryClient();
  const [kind, setKind] = useState<"newsletter" | "radio" | "podcast" | "other">("newsletter");
  const [csv, setCsv] = useState("");

  const m = useMutation({
    mutationFn: () => {
      const rows = parseCSV(csv);
      if (rows.length === 0) throw new Error("empty");
      // Detect header row
      const header = rows[0].map((h) => h.trim().toLowerCase());
      const HEADER_KEYS = [
        "name",
        "email",
        "city",
        "note",
        "lastinteractionat",
        "last_interaction_at",
        "lastinteraction",
        "last_interaction",
        "date",
        "replieddate",
        "replied_date",
      ];
      const hasHeader = header.some((h) => HEADER_KEYS.includes(h));
      const dataRows = hasHeader ? rows.slice(1) : rows;
      const pickDate = (obj: Record<string, string>) =>
        obj.lastinteractionat ||
        obj.last_interaction_at ||
        obj.lastinteraction ||
        obj.last_interaction ||
        obj.replieddate ||
        obj.replied_date ||
        obj.date ||
        "";
      const toIso = (s: string) => {
        if (!s) return undefined;
        const d = new Date(s);
        return isNaN(d.getTime()) ? undefined : d.toISOString();
      };
      const map = (row: string[]) => {
        if (hasHeader) {
          const obj: Record<string, string> = {};
          header.forEach((h, i) => { obj[h] = row[i] ?? ""; });
          return {
            name: obj.name || undefined,
            email: obj.email || undefined,
            city: obj.city || undefined,
            note: obj.note || undefined,
            lastInteractionAt: toIso(pickDate(obj)),
          };
        }
        return {
          name: row[0] || undefined,
          email: row[1] || undefined,
          city: row[2] || undefined,
          note: row[3] || undefined,
          lastInteractionAt: toIso(row[4] ?? ""),
        };
      };
      return importAudienceContacts({ kind, contacts: dataRows.map(map) });
    },
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["audience"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
      setCsv("");
      onClose();
      Alert.alert(
        "Imported",
        `${result.imported} added.${result.skipped ? ` ${result.skipped} skipped (duplicates or empty).` : ""}`,
      );
    },
    onError: () => Alert.alert("Import failed", "Check your CSV format."),
  });

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.ink }}>
        <View style={styles.modalHeader}>
          <TouchableOpacity onPress={onClose}>
            <Text style={{ color: colors.stone, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.4 }}>CANCEL</Text>
          </TouchableOpacity>
          <Text style={{ color: colors.paper, fontFamily: SERIF, fontSize: 17 }}>Import Audience</Text>
          <View style={{ width: 50 }} />
        </View>
        <HairlineDivider />
        <ScrollView contentContainerStyle={{ padding: 22 }}>
          <View
            style={{
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.ink2,
              padding: 14,
              marginBottom: 18,
            }}
          >
            <Eyebrow color={colors.stone}>YOUR DATA, YOUR FILE</Eyebrow>
            <View style={{ height: 6 }} />
            <Text
              style={{
                color: colors.paper,
                fontFamily: SERIF_ITALIC,
                fontSize: 13,
                lineHeight: 19,
              }}
            >
              We never email or message anyone you import. This list stays
              private to you. We don't share it, sell it, or use it to train
              anything. You can delete entries any time.
            </Text>
          </View>
          <Eyebrow>SOURCE</Eyebrow>
          <View style={{ height: 8 }} />
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {(["newsletter", "radio", "podcast", "other"] as const).map((k) => {
              const active = kind === k;
              return (
                <TouchableOpacity
                  key={k}
                  onPress={() => setKind(k)}
                  style={[styles.chip, { borderColor: active ? colors.paper : colors.ink2 }]}
                >
                  <Text style={{ color: active ? colors.paper : colors.stone, fontFamily: INTER_SB, fontSize: 10, letterSpacing: 1.4 }}>
                    {KIND_LABEL[k]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={{ height: 22 }} />
          <DottedDivider />
          <View style={{ height: 18 }} />
          <Eyebrow>CSV</Eyebrow>
          <View style={{ height: 6 }} />
          <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 13, lineHeight: 19 }}>
            Header row optional. Columns: name, email, city, note. Or paste raw rows.
          </Text>
          <View style={{ height: 10 }} />
          <TextInput
            value={csv}
            onChangeText={setCsv}
            multiline
            placeholder={`name,email,city,note\nJamie,jamie@x.com,Brooklyn,replied to ep 12`}
            placeholderTextColor={colors.stone}
            style={[styles.textarea, { color: colors.paper, borderColor: colors.ink2, minHeight: 200 }]}
          />
          <View style={{ height: 18 }} />
          <TouchableOpacity
            style={[styles.btn, { borderColor: colors.paper, opacity: csv.trim() && !m.isPending ? 1 : 0.5 }]}
            onPress={() => m.mutate()}
            disabled={!csv.trim() || m.isPending}
          >
            <Text style={{ color: colors.paper, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.6 }}>
              {m.isPending ? "IMPORTING…" : "IMPORT →"}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: 22, paddingVertical: 18 },
  filterBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingBottom: 12,
    gap: 10,
  },
  filterInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: SERIF,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sortBtn: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1 },
  body: { fontSize: 15, fontFamily: SERIF_ITALIC, lineHeight: 22 },
  row: { flexDirection: "row", paddingHorizontal: 22, paddingVertical: 16, gap: 12, alignItems: "center" },
  name: { fontSize: 17, fontFamily: SERIF, letterSpacing: -0.2 },
  meta: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.4, marginTop: 4 },
  note: { fontSize: 13, fontFamily: SERIF_ITALIC, marginTop: 6, lineHeight: 18 },
  smallBtn: { paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1 },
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
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1 },
  textarea: {
    fontFamily: Platform.select({ web: "monospace", default: "Courier" }) as string,
    fontSize: 13,
    lineHeight: 18,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    textAlignVertical: "top",
  },
  btn: { paddingVertical: 14, borderWidth: 1, alignItems: "center" },
});
