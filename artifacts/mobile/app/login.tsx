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
import { useRouter, Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { useColors } from "@/hooks/useColors";
import { useAppContext } from "@/context/AppContext";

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

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 40 }]}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brand}>
            <View style={[styles.brandMark, { backgroundColor: colors.primary }]}>
              <Feather name="users" size={28} color="#fff" />
            </View>
            <Text style={[styles.title, { color: colors.foreground }]}>The Crew</Text>
            <Text style={[styles.tagline, { color: colors.mutedForeground }]}>
              A friendship operating system for adults.
            </Text>
          </View>

          <View style={styles.form}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>EMAIL</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder="you@example.com"
              placeholderTextColor={colors.mutedForeground}
              style={[
                styles.input,
                { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground },
              ]}
              testID="login-email"
            />

            <Text style={[styles.label, { color: colors.mutedForeground }]}>PASSWORD</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="••••••••"
              placeholderTextColor={colors.mutedForeground}
              style={[
                styles.input,
                { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground },
              ]}
              onSubmitEditing={handleLogin}
              testID="login-password"
            />

            <TouchableOpacity
              style={[styles.signInBtn, { backgroundColor: colors.primary }]}
              onPress={handleLogin}
              disabled={submitting}
              testID="login-submit"
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.signInText}>Sign in</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity onPress={handleSeed} disabled={submitting} style={styles.demoBtn}>
              <Feather name="zap" size={14} color={colors.mutedForeground} />
              <Text style={[styles.demoText, { color: colors.mutedForeground }]}>
                Reviewer? Tap here to seed the demo account.
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.footer, { color: colors.mutedForeground }]}>
            Built for Replit 10 Buildathon · Personal CRM for adult friendships
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 28, paddingBottom: 40, gap: 32 },
  brand: { alignItems: "center", gap: 12, paddingTop: 40 },
  brandMark: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 32, fontFamily: "Inter_700Bold", letterSpacing: -0.5 },
  tagline: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center" },
  form: { gap: 8 },
  label: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1,
    marginTop: 8,
  },
  input: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  signInBtn: {
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
    marginTop: 16,
  },
  signInText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
  demoBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 14,
  },
  demoText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  footer: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
  },
});
