import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Linking,
  Platform,
} from "react-native";
import * as SMS from "expo-sms";
import * as Clipboard from "expo-clipboard";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useColors } from "@/hooks/useColors";
import { Eyebrow } from "@/components/Eyebrow";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import {
  getBridgeRequest,
  updateBridgeRequest,
  draftBridgeMessage,
  createProspect,
  type BridgeRequest,
} from "@workspace/api-client-react";

const STATUS_LABEL: Record<string, string> = {
  drafted: "DRAFTED",
  sent: "SENT",
  replied: "REPLIED",
  no_reply: "NO REPLY",
  closed: "CLOSED",
};

export default function BridgeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const bid = parseInt(String(id));

  const { data: b } = useQuery<BridgeRequest>({
    queryKey: ["bridge-request", bid],
    queryFn: () => getBridgeRequest(bid),
    enabled: !isNaN(bid),
  });

  const [text, setText] = useState("");
  const [reply, setReply] = useState("");
  const [introName, setIntroName] = useState("");

  useEffect(() => {
    if (b?.messageText && !text) setText(b.messageText);
    if (b?.replyText && !reply) setReply(b.replyText);
  }, [b]);

  const draftM = useMutation({
    mutationFn: () => draftBridgeMessage(bid),
    onSuccess: (updated) => {
      setText(updated.messageText ?? "");
      qc.invalidateQueries({ queryKey: ["bridge-requests"] });
    },
    onError: () => Alert.alert("Could not draft"),
  });

  const updateM = useMutation({
    mutationFn: (body: Parameters<typeof updateBridgeRequest>[1]) => updateBridgeRequest(bid, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bridge-requests"] });
      qc.invalidateQueries({ queryKey: ["bridge-request", bid] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
    },
  });

  const createIntroM = useMutation({
    mutationFn: () =>
      createProspect({
        name: introName,
        city: b?.city,
        source: "bridge",
        bridgeContactId: b?.contactId,
        bridgeRequestId: b?.id,
        notes: `Introduced by ${b?.contactName ?? "a friend"}`,
      }),
    onSuccess: () => {
      setIntroName("");
      qc.invalidateQueries({ queryKey: ["prospects"] });
      qc.invalidateQueries({ queryKey: ["grow-dashboard"] });
      Alert.alert("Added", "New prospect saved.");
    },
    onError: () => Alert.alert("Could not save"),
  });

  if (!b) {
    return (
      <View style={[{ flex: 1, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator color={colors.terracotta} />
      </View>
    );
  }

  const sendSms = async () => {
    await updateM.mutateAsync({ messageText: text });
    if (Platform.OS !== "web") {
      try {
        if (await SMS.isAvailableAsync()) {
          const recipients = b?.contactPhone ? [b.contactPhone] : [];
          await SMS.sendSMSAsync(recipients, text);
          updateM.mutate({ status: "sent", messageText: text });
          return;
        }
      } catch {}
    }
    await Clipboard.setStringAsync(text);
    Alert.alert(
      "Copied",
      b?.contactPhone
        ? `Message copied. Send it to ${b.contactName ?? "your contact"} (${b.contactPhone}).`
        : "Message copied to clipboard. Marking as sent.",
    );
    updateM.mutate({ status: "sent", messageText: text });
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: `Bridge: ${b.city}`,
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
            ASK · {STATUS_LABEL[b.status] ?? b.status.toUpperCase()}
          </Text>
          <Text style={[styles.heroTitle, { color: colors.paper }]}>
            {b.contactName ?? `Contact #${b.contactId}`}
          </Text>
          <Text style={[styles.city, { color: colors.stone }]}>
            "Who do you know in {b.city}?"
          </Text>
          <View style={{ height: 14 }} />
          <HairlineDivider />
        </View>

        <View style={styles.section}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Eyebrow>MESSAGE DRAFT</Eyebrow>
            <TouchableOpacity onPress={() => draftM.mutate()} disabled={draftM.isPending}>
              <Text style={{ color: colors.paper, fontFamily: INTER_SB, fontSize: 10, letterSpacing: 1.4 }}>
                {draftM.isPending ? "DRAFTING…" : "↻ DRAFT WITH AI"}
              </Text>
            </TouchableOpacity>
          </View>
          <View style={{ height: 8 }} />
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            placeholder="Write a short ask…"
            placeholderTextColor={colors.stone}
            style={[styles.textarea, { color: colors.paper, borderColor: colors.ink2 }]}
          />
          <View style={{ height: 12 }} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TouchableOpacity
              style={[styles.btn, { borderColor: colors.paper, flex: 1 }]}
              onPress={sendSms}
            >
              <Text style={{ color: colors.paper, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.4 }}>
                SEND →
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, { borderColor: colors.ink2, flex: 1 }]}
              onPress={() => updateM.mutate({ messageText: text })}
            >
              <Text style={{ color: colors.paper, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.4 }}>
                SAVE DRAFT
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.section}>
          <DottedDivider />
          <View style={{ height: 18 }} />
          <Eyebrow>STATUS</Eyebrow>
          <View style={{ height: 8 }} />
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {(["sent", "replied", "no_reply", "closed"] as const).map((s) => {
              const active = b.status === s;
              return (
                <TouchableOpacity
                  key={s}
                  style={[styles.chip, { borderColor: active ? colors.paper : colors.ink2 }]}
                  onPress={() => updateM.mutate({ status: s })}
                >
                  <Text style={{ color: active ? colors.paper : colors.stone, fontFamily: INTER_SB, fontSize: 10, letterSpacing: 1.4 }}>
                    {STATUS_LABEL[s]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <Eyebrow>REPLY</Eyebrow>
          <View style={{ height: 6 }} />
          <TextInput
            value={reply}
            onChangeText={setReply}
            multiline
            placeholder="Capture what they said…"
            placeholderTextColor={colors.stone}
            style={[styles.textarea, { color: colors.paper, borderColor: colors.ink2, minHeight: 70 }]}
          />
          <View style={{ height: 8 }} />
          <TouchableOpacity
            style={[styles.btn, { borderColor: colors.ink2 }]}
            onPress={() => updateM.mutate({ replyText: reply, status: "replied" })}
          >
            <Text style={{ color: colors.paper, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.4 }}>
              SAVE REPLY
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.section}>
          <DottedDivider />
          <View style={{ height: 18 }} />
          <Eyebrow>ADD AN INTRO</Eyebrow>
          <View style={{ height: 6 }} />
          <Text style={{ color: colors.stone, fontFamily: SERIF_ITALIC, fontSize: 13, lineHeight: 19 }}>
            They mentioned a name. Add them as a prospect.
          </Text>
          <View style={{ height: 10 }} />
          <TextInput
            value={introName}
            onChangeText={setIntroName}
            placeholder="Their name"
            placeholderTextColor={colors.stone}
            style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
          />
          <View style={{ height: 10 }} />
          <TouchableOpacity
            style={[styles.btn, { borderColor: colors.paper, opacity: introName.trim() ? 1 : 0.5 }]}
            onPress={() => createIntroM.mutate()}
            disabled={!introName.trim() || createIntroM.isPending}
          >
            <Text style={{ color: colors.paper, fontFamily: INTER_SB, fontSize: 11, letterSpacing: 1.4 }}>
              {createIntroM.isPending ? "ADDING…" : "ADD AS PROSPECT →"}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  heroBlock: { paddingHorizontal: 22, paddingTop: 22 },
  eyebrow: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  heroTitle: { fontSize: 28, fontFamily: SERIF, letterSpacing: -0.4, marginTop: 4 },
  city: { fontSize: 15, fontFamily: SERIF_ITALIC, marginTop: 4 },
  section: { paddingHorizontal: 22, paddingTop: 22 },
  textarea: {
    fontFamily: SERIF,
    fontSize: 15,
    lineHeight: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    minHeight: 110,
    textAlignVertical: "top",
  },
  input: {
    fontSize: 16,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  btn: { paddingVertical: 14, borderWidth: 1, alignItems: "center" },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1 },
});
