import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  Switch,
  Pressable,
  ActivityIndicator,
  Alert,
  Linking,
} from "react-native";
import { Stack, useRouter, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Contacts from "expo-contacts";
import * as Calendar from "expo-calendar";
import * as SMS from "expo-sms";
import * as WebBrowser from "expo-web-browser";
import * as ExpoLinking from "expo-linking";
import { useLocalSearchParams } from "expo-router";

import { useColors } from "@/hooks/useColors";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { PrintHeader } from "@/components/PrintHeader";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import { useAppContext } from "@/context/AppContext";
import {
  listIntegrations,
  connectIntegration,
  disconnectIntegration,
  initGoogleOauth,
  type Integration as ApiIntegration,
} from "@workspace/api-client-react";

interface IntegrationDef {
  id: string;
  name: string;
  blurb: string;
  status: "live" | "pro" | "impossible";
  kind?: "user_action" | "infra";
}

// Server-side infrastructure integrations are always "on" and not
// user-toggleable. Tracked locally too so the UI never shows them as a
// toggle when the integrations fetch fails.
const INFRA_IDS = new Set(["claude", "google-places"]);

const INTEGRATIONS: IntegrationDef[] = [
  { id: "contacts", name: "Apple Contacts", blurb: "Imports name, phone, email, photo on demand.", status: "live" },
  { id: "sms", name: "iMessage / SMS", blurb: "expo-sms hand-off for invites.", status: "live" },
  { id: "claude", name: "Anthropic Claude", blurb: "Drafts invitation copy and resolves conflicts.", status: "live" },
  { id: "google-places", name: "Google Places", blurb: "Venue search + scoring for the Plan wizard.", status: "live" },
  { id: "calendar", name: "Apple Calendar", blurb: "Adds confirmed hangs to the system calendar.", status: "live" },
  { id: "google-calendar", name: "Google Calendar", blurb: "Push confirmed hangs to your own Google Calendar.", status: "live" },
  { id: "google-gmail", name: "Gmail", blurb: "Send invitations from your own Gmail address.", status: "live" },
  { id: "google-contacts", name: "Google Contacts", blurb: "Pull names, emails & phones from your Google account.", status: "live" },
  { id: "whatsapp", name: "WhatsApp", blurb: "Deep-link handoff for international friends.", status: "live" },
  { id: "revenuecat", name: "RevenueCat", blurb: "Pro entitlement & 30-day demo trial.", status: "live" },
  { id: "bio-enrich", name: "Bio Enrichment", blurb: "Public-data refresh of contact bios.", status: "pro" },
  { id: "free-busy", name: "Free/Busy", blurb: "Privacy-preserving calendar overlap.", status: "pro" },
  { id: "voice", name: "Voice Memos", blurb: "30-second audio notes on any contact.", status: "pro" },
  { id: "facebook", name: "Facebook Friends", blurb: "API closed since 2018.", status: "impossible" },
  { id: "instagram", name: "Instagram DMs", blurb: "Not exposed to third-party developers.", status: "impossible" },
  { id: "imessage-history", name: "iMessage History", blurb: "Sandboxed, no developer access.", status: "impossible" },
];

const STATUS_LABEL: Record<string, string> = { live: "LIVE", pro: "PRO", impossible: "N/A" };

class HandshakeError extends Error {}

function showAlert(title: string, message: string): void {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

// Run the device-side handshake required to actually connect this integration.
// Returns the metadata to persist on success. Throws HandshakeError when the
// user denies permission, the platform doesn't support it, or the integration
// has no presence on the device (e.g. WhatsApp not installed).
async function runHandshake(
  id: string,
): Promise<Record<string, unknown> | undefined> {
  switch (id) {
    case "contacts": {
      const { status } = await Contacts.requestPermissionsAsync();
      if (status !== "granted") {
        throw new HandshakeError("Contacts permission was denied.");
      }
      return { permission: "granted" };
    }
    case "sms": {
      const available = await SMS.isAvailableAsync();
      if (!available) {
        throw new HandshakeError("SMS is not available on this device.");
      }
      return { available: true };
    }
    case "calendar": {
      const { status } = await Calendar.requestCalendarPermissionsAsync();
      if (status !== "granted") {
        throw new HandshakeError("Calendar permission was denied.");
      }
      // Confirm we can actually read calendars — the real proof that the
      // permission grant works end-to-end.
      try {
        const calendars = await Calendar.getCalendarsAsync(
          Calendar.EntityTypes.EVENT,
        );
        return { permission: "granted", calendarCount: calendars.length };
      } catch (err) {
        throw new HandshakeError(
          err instanceof Error ? err.message : "Could not read calendars.",
        );
      }
    }
    case "whatsapp": {
      const supported = await Linking.canOpenURL("whatsapp://send").catch(
        () => false,
      );
      if (!supported) {
        throw new HandshakeError(
          "WhatsApp is not installed. Install it from the App Store and try again.",
        );
      }
      return { installed: true };
    }
    default:
      return undefined;
  }
}

type GoogleScope = "calendar" | "gmail" | "contacts";

function googleScopeForId(id: string): GoogleScope | null {
  if (id === "google-calendar") return "calendar";
  if (id === "google-gmail") return "gmail";
  if (id === "google-contacts") return "contacts";
  return null;
}

export default function IntegrationsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 32 : insets.top;
  const { userId, isProActive } = useAppContext();
  const params = useLocalSearchParams<{ google?: string; scope?: string; reason?: string }>();

  const [serverState, setServerState] = useState<Record<string, ApiIntegration>>({});
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    if (!userId) {
      setServerState({});
      return;
    }
    setLoading(true);
    try {
      const list = await listIntegrations();
      const next: Record<string, ApiIntegration> = {};
      for (const item of list) next[item.id] = item;
      setServerState(next);
    } catch {
      // Leave state untouched; toggles will reflect last-known values.
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  // Re-fetch when returning from the paywall (Pro activation may have flipped).
  useEffect(() => {
    if (isProActive) loadState();
  }, [isProActive, loadState]);

  // Refresh on tab/window focus so the OAuth tab popping back updates state.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onFocus = () => { loadState(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadState]);

  // Surface the result of a returning OAuth round-trip exactly once.
  useEffect(() => {
    if (!params.google) return;
    if (params.google === "connected") {
      showAlert("Google connected", `${params.scope ?? "Account"} is now linked.`);
      loadState();
    } else if (params.google === "error") {
      showAlert(
        "Google connection failed",
        params.reason ? String(params.reason) : "Please try again.",
      );
    }
    // Clear the query so the alert doesn't fire again on re-render.
    router.setParams({ google: undefined, scope: undefined, reason: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.google]);

  // Kick off a Google OAuth round-trip. On native we use an in-app browser
  // session; on web we open a new tab (Google's consent screen refuses to
  // render inside our preview iframe via X-Frame-Options).
  const beginGoogleOauth = useCallback(
    async (scope: GoogleScope) => {
      const returnUrl =
        Platform.OS === "web"
          ? `${window.location.origin}${window.location.pathname}`
          : ExpoLinking.createURL("/integrations");
      const { authorizeUrl } = await initGoogleOauth({ scope, returnUrl });
      if (Platform.OS === "web") {
        window.open(authorizeUrl, "_blank", "noopener,noreferrer");
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(authorizeUrl, returnUrl);
      if (result.type === "success" && result.url) {
        const parsed = ExpoLinking.parse(result.url);
        const g = parsed.queryParams?.google;
        const s = parsed.queryParams?.scope;
        if (g === "connected") {
          showAlert("Google connected", `${s ?? scope} is now linked.`);
        } else if (g === "error") {
          const reason = parsed.queryParams?.reason;
          showAlert(
            "Google connection failed",
            reason ? String(reason) : "Please try again.",
          );
        }
        await loadState();
      }
    },
    [loadState],
  );

  const confirmDisconnect = useCallback(
    (intg: IntegrationDef, email?: string | null) => {
      const doDisconnect = async () => {
        setBusyId(intg.id);
        try {
          await disconnectIntegration(intg.id);
          await loadState();
        } catch {
          showAlert(intg.name, "Could not disconnect. Please try again.");
        } finally {
          setBusyId(null);
        }
      };
      const message = email
        ? `Disconnect ${email} from ${intg.name}?`
        : `Disconnect ${intg.name}?`;
      if (Platform.OS === "web") {
        if (typeof window !== "undefined" && window.confirm(message)) {
          void doDisconnect();
        }
        return;
      }
      Alert.alert(intg.name, message, [
        { text: "Cancel", style: "cancel" },
        { text: "Disconnect", style: "destructive", onPress: () => void doDisconnect() },
      ]);
    },
    [loadState],
  );

  const handleToggle = useCallback(
    async (intg: IntegrationDef, nextValue: boolean) => {
      if (!userId) {
        router.push("/login" as Href);
        return;
      }
      if (intg.status === "impossible") return;
      // RevenueCat connection IS the Pro purchase — route to the paywall
      // which performs the real activation flow.
      if (intg.id === "revenuecat" && nextValue) {
        router.push("/paywall" as Href);
        return;
      }
      if (intg.status === "pro" && !isProActive && nextValue) {
        router.push("/paywall" as Href);
        return;
      }
      // Google OAuth flows are handled out-of-band: connecting opens the
      // consent screen; disconnecting hits DELETE /integrations/:id which
      // also revokes the grant at Google.
      const googleScope = googleScopeForId(intg.id);
      if (googleScope && nextValue) {
        setBusyId(intg.id);
        try {
          await beginGoogleOauth(googleScope);
        } catch {
          showAlert(intg.name, "Could not start Google sign-in. Please try again.");
        } finally {
          setBusyId(null);
        }
        return;
      }
      setBusyId(intg.id);
      try {
        if (nextValue) {
          let metadata: Record<string, unknown> | undefined;
          try {
            metadata = await runHandshake(intg.id);
          } catch (err) {
            const msg = err instanceof Error ? err.message : "Handshake failed.";
            showAlert(intg.name, msg);
            return;
          }
          const result = await connectIntegration(
            intg.id,
            metadata ? { metadata } : {},
          );
          setServerState((prev) => ({ ...prev, [intg.id]: result }));
        } else {
          await disconnectIntegration(intg.id);
          setServerState((prev) => {
            const next = { ...prev };
            const existing = next[intg.id];
            if (existing) next[intg.id] = { ...existing, connected: false, connectedAt: null };
            return next;
          });
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.message.includes("402")
            ? "Pro subscription required."
            : "Could not update integration. Please try again.";
        showAlert(intg.name, msg);
      } finally {
        setBusyId(null);
      }
    },
    [beginGoogleOauth, isProActive, router, userId],
  );

  // Pro RevenueCat connection is implicitly true when Pro is active.
  const revenueCatConnected = isProActive;

  const sections: Array<{ key: IntegrationDef["status"]; label: string; sub: string }> = [
    { key: "live", label: "LIVE IN V1", sub: "wired and shipping today" },
    { key: "pro", label: "PRO TIER", sub: "behind the $4.99/mo paywall" },
    { key: "impossible", label: "NOT POSSIBLE", sub: "platform-restricted, listed for honesty" },
  ];

  return (
    <>
      <Stack.Screen
        options={{
          title: "Integrations",
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: SERIF, fontSize: 17 },
        }}
      />
      <View style={[styles.container, { backgroundColor: colors.ink }]}>
        <View style={{ paddingTop: topPad }}>
          <StatusBar9to41 title="Integrations" />
        </View>
        <PrintHeader
          title="The Wires."
          eyebrow="No. 04a — INTEGRATIONS"
          meta="thirteen entries · three buckets"
        />
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
        >
          {sections.map((sec) => {
            const items = INTEGRATIONS.filter((i) => i.status === sec.key);
            return (
              <View key={sec.key} style={{ marginTop: 18 }}>
                <Eyebrow color={sec.key === "pro" ? colors.terracotta : colors.stone}>{sec.label}</Eyebrow>
                <Text style={[styles.subLabel, { color: colors.stone }]}>{sec.sub}</Text>
                <View style={{ height: 8 }} />
                {sec.key === "pro" ? <DottedDivider /> : <HairlineDivider />}
                {items.map((intg) => {
                  const remote = serverState[intg.id];
                  const isInfra = INFRA_IDS.has(intg.id) || remote?.kind === "infra";
                  const isRevenueCat = intg.id === "revenuecat";
                  const connected = isRevenueCat
                    ? revenueCatConnected
                    : Boolean(remote?.connected);
                  const proLocked = sec.key === "pro" && !isProActive;
                  const isBusy = busyId === intg.id;
                  const interactive = sec.key !== "impossible" && !isInfra;
                  const googleEmail =
                    remote?.oauth === "google" && connected
                      ? ((remote.metadata as { email?: string | null } | null)?.email ?? null)
                      : null;
                  const canLongPressDisconnect =
                    interactive && connected && remote?.oauth === "google" && !isBusy;
                  return (
                    <React.Fragment key={intg.id}>
                      <Pressable
                        style={styles.row}
                        onLongPress={
                          canLongPressDisconnect
                            ? () => confirmDisconnect(intg, googleEmail)
                            : undefined
                        }
                        delayLongPress={400}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.name, { color: colors.paper }]}>{intg.name}</Text>
                          <Text style={[styles.blurb, { color: colors.stone }]}>{intg.blurb}</Text>
                          {googleEmail ? (
                            <Text style={[styles.email, { color: colors.paper }]}>
                              {googleEmail} · long-press to disconnect
                            </Text>
                          ) : null}
                        </View>
                        {isInfra ? (
                          <Text style={[styles.status, { color: colors.stone }]}>
                            ALWAYS ON
                          </Text>
                        ) : !interactive ? (
                          <Text style={[styles.status, { color: colors.ink3 }]}>
                            {STATUS_LABEL[sec.key]}
                          </Text>
                        ) : isBusy ? (
                          <ActivityIndicator color={colors.paper} />
                        ) : proLocked ? (
                          <Pressable
                            onPress={() => router.push("/paywall" as Href)}
                            hitSlop={8}
                          >
                            <Text style={[styles.status, { color: colors.terracotta }]}>
                              UNLOCK PRO →
                            </Text>
                          </Pressable>
                        ) : isRevenueCat && !connected ? (
                          <Pressable
                            onPress={() => router.push("/paywall" as Href)}
                            hitSlop={8}
                          >
                            <Text style={[styles.status, { color: colors.terracotta }]}>
                              ACTIVATE →
                            </Text>
                          </Pressable>
                        ) : (
                          <Switch
                            value={connected}
                            onValueChange={(v) => handleToggle(intg, v)}
                            disabled={loading || !userId || (isRevenueCat && connected)}
                            trackColor={{ false: colors.ink3, true: colors.terracotta }}
                            thumbColor={connected ? colors.paper : colors.stone}
                            ios_backgroundColor={colors.ink3}
                          />
                        )}
                      </Pressable>
                      <HairlineDivider />
                    </React.Fragment>
                  );
                })}
              </View>
            );
          })}
        </ScrollView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  subLabel: { fontSize: 11, fontFamily: SERIF_ITALIC, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 14, gap: 12 },
  name: { fontSize: 16, fontFamily: SERIF, letterSpacing: -0.2 },
  blurb: { fontSize: 12, fontFamily: SERIF_ITALIC, marginTop: 4, lineHeight: 17 },
  email: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 0.4, marginTop: 4 },
  status: { fontSize: 9, fontFamily: INTER_SB, letterSpacing: 1.6 },
});
