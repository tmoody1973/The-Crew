import React, { useMemo } from "react";
import { View, Text, StyleSheet, SectionList, Platform, ActivityIndicator } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { listContacts } from "@workspace/api-client-react";
import { ContactCard, type ContactSummary } from "@/components/ContactCard";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { PrintHeader } from "@/components/PrintHeader";
import { HairlineDivider } from "@/components/HairlineDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF } from "@/constants/fonts";

export default function ContactsDirectoryScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data, isLoading } = useQuery({ queryKey: ["contacts"], queryFn: () => listContacts() });
  const contacts = (data ?? []) as ContactSummary[];

  const sections = useMemo(() => {
    const grouped: Record<string, ContactSummary[]> = {};
    for (const c of [...contacts].sort((a, b) => a.name.localeCompare(b.name))) {
      const letter = (c.name[0] ?? "?").toUpperCase();
      grouped[letter] ??= [];
      grouped[letter].push(c);
    }
    return Object.keys(grouped)
      .sort()
      .map((title) => ({ title, data: grouped[title] }));
  }, [contacts]);

  const topPad = Platform.OS === "web" ? 32 : insets.top;

  return (
    <>
      <Stack.Screen
        options={{
          title: "Contacts",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <View style={{ paddingTop: topPad }}>
          <StatusBar9to41 title="Contacts" />
        </View>
        <PrintHeader
          title="Directory."
          eyebrow="No. 01a — EVERY NAME"
          meta={`${contacts.length} entries · alphabetical`}
        />
        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.terracotta} />
          </View>
        ) : (
          <SectionList
            sections={sections}
            keyExtractor={(c) => c.id.toString()}
            stickySectionHeadersEnabled={false}
            contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
            ItemSeparatorComponent={() => <HairlineDivider />}
            renderSectionHeader={({ section }) => (
              <View style={[styles.sectionHeader, { backgroundColor: colors.ink }]}>
                <Eyebrow>{section.title}</Eyebrow>
                <View style={{ height: 6 }} />
                <HairlineDivider />
              </View>
            )}
            renderSectionFooter={() => <View style={{ height: 16 }} />}
            renderItem={({ item }) => (
              <ContactCard contact={item} onPress={() => router.push(`/contact/${item.id}`)} />
            )}
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  sectionHeader: { paddingHorizontal: 22, paddingTop: 18 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
