import React, { useState } from "react";
import {
  View,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
} from "react-native";
import { useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { HairlineDivider } from "@/components/HairlineDivider";
import { PT } from "@/components/PT";
import { StatusBarRow } from "@/components/StatusBarRow";
import { SANS_REGULAR } from "@/constants/typography";
import { useAppContext } from "@/context/AppContext";
import { useColors } from "@/hooks/useColors";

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
        showInfo(
          "Demo ready",
          `Email: ${data.loginEmail}\nPassword: ${data.loginPassword}\n\nTap "Sign in" to continue.`,
        );
      } else {
        showInfo("Done", "Seed result: " + JSON.stringify(data));
      }
    } catch {
      showInfo("Error", "Could not contact the server.");
    } finally {
      setSubmitting(false);
    }
  };

  const topPad = Platform.OS === "web" ? 8 : insets.top;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[styles.container, { backgroundColor: colors.ink, paddingTop: topPad }]}
      >
        <StatusBarRow />
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brand}>
            <PT preset="eyebrow" color={colors.stone}>
              Welcome
            </PT>
            <PT preset="serifDisplay" style={styles.title}>
              the people who matter.
            </PT>
            <PT preset="serifItalic" color={colors.stone} style={styles.tagline}>
              "a friendship is a function of hours · Hall, 2018."
            </PT>
          </View>

          <View style={styles.form}>
            <PT preset="meta" color={colors.stone}>
              Email
            </PT>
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

            <PT preset="meta" color={colors.stone} style={{ marginTop: 16 }}>
              Password
            </PT>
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
              style={styles.signInBtn}
              onPress={handleLogin}
              disabled={submitting}
              testID="login-submit"
            >
              {submitting ? (
                <ActivityIndicator color={colors.terracotta} />
              ) : (
                <PT preset="cta" color={colors.terracotta}>
                  Sign in  →
                </PT>
              )}
            </TouchableOpacity>

            <HairlineDivider style={{ marginTop: 24 }} />

            <TouchableOpacity onPress={handleSeed} disabled={submitting} style={styles.demoBtn}>
              <PT preset="meta" color={colors.stone}>
                Reviewer? Tap to seed the demo account.
              </PT>
            </TouchableOpacity>
          </View>

          <PT preset="meta" color={colors.stone} align="center" style={styles.footer}>
            The Crew · for the people who matter
          </PT>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 28, gap: 28 },
  brand: { gap: 12, paddingTop: 60, alignItems: "center" },
  title: { fontSize: 30, lineHeight: 34, textAlign: "center", marginTop: 4 },
  tagline: { fontSize: 14, textAlign: "center", marginTop: 6 },
  form: { gap: 8 },
  input: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    fontSize: 16,
    fontFamily: SANS_REGULAR,
    marginTop: 6,
  },
  signInBtn: {
    paddingVertical: 22,
    alignItems: "center",
  },
  demoBtn: {
    paddingVertical: 18,
    alignItems: "center",
  },
  footer: { marginTop: 12 },
});
