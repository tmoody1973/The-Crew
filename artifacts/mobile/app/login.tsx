import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
} from "react-native";
import { useRouter, Stack, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { useAppContext } from "@/context/AppContext";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";

export default function LoginScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { signIn } = useAppContext();
  const [email, setEmail] = useState("tarik@thecrew.app");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const showInfo = (title: string, message: string) => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
      return;
    }
    Alert.alert(title, message);
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      showInfo("Missing fields", "Email and password are required.");
      return;
    }
    setSubmitting(true);
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await signIn(email.trim(), password);
      router.replace("/(tabs)");
    } catch {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      showInfo("Login failed", "Check your email and password.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSeed = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(`https://${process.env.EXPO_PUBLIC_DOMAIN}/api/seed/demo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (data.loginEmail && data.loginPassword) {
        setEmail(data.loginEmail);
        setPassword(data.loginPassword);
        showInfo("Demo ready", `Email: ${data.loginEmail}\nPassword: ${data.loginPassword}\n\nTap "Sign in" to continue.`);
      } else {
        showInfo("Done", "Seed result: " + JSON.stringify(data));
      }
    } catch {
      showInfo("Error", "Could not contact the server.");
    } finally {
      setSubmitting(false);
    }
  };

  const topPad = Platform.OS === "web" ? 32 : insets.top;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[styles.container, { backgroundColor: colors.ink }]}
      >
        <View style={{ paddingTop: topPad }}>
          <StatusBar9to41 />
        </View>
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brand}>
            <Text style={[styles.eyebrow, { color: colors.stone }]}>VOL. 01 — A FRIENDSHIP O.S.</Text>
            <Text style={[styles.title, { color: colors.paper }]}>The{"\n"}Crew.</Text>
            <Text style={[styles.tagline, { color: colors.stone }]}>
              Hall hours · Dunbar tiers · letterpress invites for the people who matter.
            </Text>
            <View style={{ height: 18 }} />
            <DottedDivider />
          </View>

          <View style={styles.form}>
            <Eyebrow>EMAIL</Eyebrow>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder="you@example.com"
              placeholderTextColor={colors.stone}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              testID="login-email"
            />

            <View style={{ height: 18 }} />
            <Eyebrow>PASSWORD</Eyebrow>
            <TextInput
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="••••••••"
              placeholderTextColor={colors.stone}
              style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
              onSubmitEditing={handleLogin}
              testID="login-password"
            />

            <TouchableOpacity
              style={[styles.signInBtn, { borderColor: colors.terracotta }]}
              onPress={handleLogin}
              disabled={submitting}
              testID="login-submit"
            >
              {submitting ? (
                <ActivityIndicator color={colors.terracotta} />
              ) : (
                <Text style={[styles.signInText, { color: colors.terracotta }]}>SIGN IN →</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity onPress={handleSeed} disabled={submitting} style={styles.demoBtn}>
              <Text style={[styles.demoText, { color: colors.stone }]}>
                Reviewer? Tap here to seed the demo account.
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => router.push("/onboarding" as Href)}
              style={styles.firstTimeBtn}
            >
              <Text style={[styles.firstTimeText, { color: colors.terracotta }]}>
                FIRST TIME? READ THE THESIS →
              </Text>
            </TouchableOpacity>
          </View>

          <View style={{ paddingTop: 30 }}>
            <HairlineDivider />
            <Text style={[styles.footer, { color: colors.stone }]}>
              Built for Replit 10 Buildathon · Personal CRM for adult friendships
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 28, paddingBottom: 40, paddingTop: 32 },
  brand: { gap: 10, paddingTop: 24 },
  eyebrow: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.8 },
  title: { fontSize: 64, fontFamily: SERIF, letterSpacing: -1.5, lineHeight: 64 },
  tagline: { fontSize: 14, fontFamily: SERIF, fontStyle: "italic", lineHeight: 20, marginTop: 6 },
  form: { paddingTop: 32 },
  input: {
    fontSize: 17,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 6,
  },
  signInBtn: {
    paddingVertical: 16,
    borderWidth: 1,
    alignItems: "center",
    marginTop: 28,
  },
  signInText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.8 },
  demoBtn: { paddingVertical: 14, alignItems: "center" },
  demoText: { fontSize: 12, fontFamily: SERIF, fontStyle: "italic", textAlign: "center" },
  firstTimeBtn: { paddingVertical: 10, alignItems: "center" },
  firstTimeText: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  footer: {
    fontSize: 10,
    fontFamily: INTER_SB,
    letterSpacing: 1.4,
    textAlign: "center",
    paddingTop: 18,
  },
});
