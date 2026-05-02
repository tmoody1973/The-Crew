import React from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Platform, ActivityIndicator } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { getHang } from "@workspace/api-client-react";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { MonogramTile } from "@/components/MonogramTile";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";

const STATUS_GLYPH: Record<string, string> = {
  yes: "◆",
  no: "◇",
  maybe: "⋯",
  proposed_other: "↺",
  pending: "·",
};

const STATUS_LABEL: Record<string, string> = {
  yes: "ACCEPTED",
  no: "DECLINED",
  maybe: "TENTATIVE",
  proposed_other: "ALTERNATE PROPOSED",
  pending: "AWAITING REPLY",
};

const STATUS_COPY: Record<string, string> = {
  yes: "Confirmed for the time you proposed.",
  no: "Sent regrets. They asked you to count them in next time.",
  maybe: "Holding the slot but not sure yet. Follow up in a day.",
  proposed_other: "Wants the same plan at a different time. See their suggestion below.",
  pending: "No response yet. Invite is open.",
};

export default function ReplyReceiptScreen() {
  const { id, contactId } = useLocalSearchParams<{ id: string; contactId: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 32 : insets.top;

  const hangIdNum = id ? parseInt(id) : NaN;
  const { data: hang, isLoading } = useQuery({
    queryKey: ["hang", id],
    queryFn: () => getHang(hangIdNum),
    enabled: Number.isFinite(hangIdNum),
  });

  const invitation = hang?.invitations?.find((i) => String(i.contactId) === String(contactId));
  const contact = invitation?.contact;

  if (isLoading) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: colors.ink }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  if (!invitation || !contact) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={[styles.container, styles.center, { backgroundColor: colors.ink, padding: 40, gap: 12 }]}>
          <Text style={[styles.errTitle, { color: colors.paper }]}>No reply on file.</Text>
          <Text style={[styles.errSub, { color: colors.stone }]}>This contact wasn't invited to this hang.</Text>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={[styles.close, { color: colors.terracotta }]}>← BACK</Text>
          </TouchableOpacity>
        </View>
      </>
    );
  }

  const status = invitation.status ?? "pending";
  const respondedAt = invitation.respondedAt
    ? new Date(invitation.respondedAt as string).toLocaleString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <View style={{ paddingTop: topPad }}>
          <StatusBar9to41 title="Reply" />
        </View>

        <View style={styles.closeRow}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
            <Text style={[styles.close, { color: colors.stone }]}>CLOSE ✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 26, paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
        >
          <Eyebrow>RECEIPT · No. {String(invitation.id ?? contactId).slice(0, 6).toUpperCase()}</Eyebrow>
          <View style={{ height: 14 }} />
          <View style={styles.heroRow}>
            <MonogramTile name={contact.name} size={64} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: colors.paper }]}>{contact.name}</Text>
              <Text style={[styles.subline, { color: colors.stone }]}>
                replied {respondedAt ?? "—"}
              </Text>
            </View>
          </View>

          <View style={{ height: 22 }} />
          <DottedDivider />
          <View style={{ height: 22 }} />

          <View style={styles.statusBlock}>
            <Text style={[styles.statusGlyph, { color: colors.terracotta }]}>
              {STATUS_GLYPH[status] ?? "·"}
            </Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.statusLabel, { color: colors.terracotta }]}>
                {STATUS_LABEL[status] ?? status.toUpperCase()}
              </Text>
              <Text style={[styles.statusCopy, { color: colors.paper }]}>
                {STATUS_COPY[status] ?? "On file."}
              </Text>
            </View>
          </View>

          {invitation.proposedAlternate ? (
            <>
              <View style={{ height: 22 }} />
              <HairlineDivider />
              <View style={{ height: 14 }} />
              <Eyebrow>THEIR SUGGESTION</Eyebrow>
              <View style={[styles.altBlock, { borderColor: colors.ink2 }]}>
                <Text style={[styles.altText, { color: colors.paper }]}>
                  {invitation.proposedAlternate}
                </Text>
              </View>
            </>
          ) : null}

          <View style={{ height: 22 }} />
          <HairlineDivider />
          <View style={{ height: 14 }} />
          <Eyebrow>HANG</Eyebrow>
          <Text style={[styles.hangSummary, { color: colors.paper }]}>
            {hang?.placeName ?? "Place TBD"}
          </Text>
          {hang?.scheduledAt ? (
            <Text style={[styles.hangSub, { color: colors.stone }]}>
              {new Date(hang.scheduledAt as string).toLocaleString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </Text>
          ) : null}
        </ScrollView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  closeRow: { paddingHorizontal: 22, paddingTop: 12, alignItems: "flex-end" },
  close: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  name: { fontSize: 28, fontFamily: SERIF, letterSpacing: -0.5 },
  subline: { fontSize: 12, fontFamily: SERIF_ITALIC, marginTop: 4 },
  statusBlock: { flexDirection: "row", gap: 18, alignItems: "flex-start" },
  statusGlyph: { fontSize: 56, fontFamily: SERIF, lineHeight: 60, width: 60 },
  statusLabel: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.8 },
  statusCopy: { fontSize: 17, fontFamily: SERIF, lineHeight: 24, marginTop: 6 },
  altBlock: { borderWidth: 1, padding: 14, marginTop: 8 },
  altText: { fontSize: 16, fontFamily: SERIF_ITALIC, lineHeight: 22 },
  hangSummary: { fontSize: 19, fontFamily: SERIF, marginTop: 6, letterSpacing: -0.2 },
  hangSub: { fontSize: 13, fontFamily: SERIF_ITALIC, marginTop: 4 },
  errTitle: { fontSize: 22, fontFamily: SERIF, textAlign: "center" },
  errSub: { fontSize: 13, fontFamily: SERIF_ITALIC, textAlign: "center" },
});
