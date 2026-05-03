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
import * as Haptics from "expo-haptics";

import * as AppleAuthentication from "expo-apple-authentication";

import { requestPasswordReset } from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";
import { useAppContext } from "@/context/AppContext";
import {
  APPLE_AUTH_AVAILABLE,
  appleSignIn,
  useGoogleAuth,
} from "@/lib/socialAuth";
import { StatusBar9to41 } from "@/components/StatusBar9to41";
import { HairlineDivider } from "@/components/HairlineDivider";
import { DottedDivider } from "@/components/DottedDivider";
import { Eyebrow } from "@/components/Eyebrow";
import { SERIF, SERIF_ITALIC, INTER_SB } from "@/constants/fonts";
import { THESIS_CARDS } from "./onboarding";

// Single source of truth for the three thesis cards lives in onboarding.tsx.
const THESIS = THESIS_CARDS;

type Mode = "landing" | "signin" | "signup" | "forgot";

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  confirm?: string;
  terms?: string;
  form?: string;
}

export default function LoginScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { signIn, signUp, signInWithGoogleToken, signInWithAppleToken } =
    useAppContext();
  const googleAuth = useGoogleAuth();

  const [mode, setMode] = useState<Mode>("landing");
  // Step 0..2 = thesis cards, step 3 = signup form.
  const [signupStep, setSignupStep] = useState(0);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const showInfo = (title: string, message: string) => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
      return;
    }
    Alert.alert(title, message);
  };

  const goToLanding = () => {
    setMode("landing");
    setSignupStep(0);
    setErrors({});
  };

  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSent, setForgotSent] = useState(false);

  const handleForgot = async () => {
    setErrors({});
    const value = forgotEmail.trim();
    if (!value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setErrors({ form: "Enter the email you signed up with." });
      return;
    }
    setSubmitting(true);
    try {
      // The endpoint always returns 200, so we don't differentiate between
      // "address not found" and "email sent" — that's the whole point of the
      // anti-enumeration design.
      await requestPasswordReset({ email: value });
      safeHaptic("ok");
      setForgotSent(true);
    } catch {
      // 429 ends up here. Show a soft message; don't reveal anything else.
      setErrors({ form: "Too many requests. Try again in a bit." });
      safeHaptic("err");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAppleSignIn = async () => {
    setErrors({});
    setSubmitting(true);
    try {
      const result = await appleSignIn();
      if (!result) {
        setErrors({ form: "Apple sign-in was cancelled." });
        return;
      }
      safeHaptic("ok");
      await signInWithAppleToken(result.identityToken, result.fullName);
      router.replace("/(tabs)");
    } catch (err: unknown) {
      // The native dialog throws ERR_REQUEST_CANCELED when the user dismisses.
      const code = (err as { code?: string })?.code;
      if (code === "ERR_REQUEST_CANCELED") {
        // Quiet cancel — no error shown.
        return;
      }
      const data = (err as { data?: { code?: string; error?: string } })?.data;
      if (data?.code === "apple_no_email") {
        setErrors({
          form: "Apple didn't share an email. Try again and choose 'Share My Email'.",
        });
      } else {
        setErrors({ form: "Apple sign-in didn't work. Try again." });
      }
      safeHaptic("err");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrors({});
    if (!googleAuth.configured) {
      setErrors({
        form: "Google sign-in isn't configured for this build yet.",
      });
      return;
    }
    setSubmitting(true);
    try {
      const result = await googleAuth.promptAsync();
      if (!result) {
        setErrors({ form: "Google sign-in was cancelled." });
        return;
      }
      safeHaptic("ok");
      await signInWithGoogleToken(result.idToken);
      router.replace("/(tabs)");
    } catch {
      setErrors({ form: "Google sign-in didn't work. Try again." });
      safeHaptic("err");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignIn = async () => {
    setErrors({});
    if (!email.trim() || !password) {
      setErrors({ form: "Email and password are required." });
      return;
    }
    setSubmitting(true);
    try {
      safeHaptic("ok");
      await signIn(email.trim(), password);
      router.replace("/(tabs)");
    } catch {
      setErrors({ form: "Check your email and password." });
      safeHaptic("err");
    } finally {
      setSubmitting(false);
    }
  };

  const validateSignup = (): FieldErrors => {
    const e: FieldErrors = {};
    if (!name.trim()) e.name = "What should we call you?";
    if (!email.trim()) e.email = "Email is required.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      e.email = "That doesn't look like an email.";
    if (!password) e.password = "Choose a password.";
    else if (password.length < 8) e.password = "At least 8 characters, please.";
    if (confirm !== password) e.confirm = "Passwords don't match.";
    if (!acceptedTerms) e.terms = "Please acknowledge the agreement to continue.";
    return e;
  };

  const safeHaptic = (kind: "warn" | "ok" | "err") => {
    // Haptics is a no-op on web but can reject in some runtimes — swallow.
    try {
      if (kind === "warn") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      else if (kind === "ok") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      else void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } catch {
      // ignore
    }
  };

  const handleSignUp = async () => {
    const v = validateSignup();
    if (Object.keys(v).length > 0) {
      setErrors(v);
      safeHaptic("warn");
      return;
    }
    setErrors({});
    setSubmitting(true);
    safeHaptic("ok");
    try {
      await signUp(name.trim(), email.trim(), password);
      router.replace("/(tabs)");
    } catch (err: unknown) {
      // The generated ApiError throws with `.data` (the parsed JSON body)
      // and may also expose `.response`; check both shapes defensively.
      const anyErr = err as {
        response?: { data?: { code?: string; error?: string } };
        data?: { code?: string; error?: string };
        status?: number;
      };
      const data = anyErr?.data ?? anyErr?.response?.data;
      const code = data?.code;
      const message = data?.error;
      if (code === "email_in_use") setErrors({ email: "That email is already in use." });
      else if (code === "invalid_email") setErrors({ email: message ?? "Invalid email." });
      else if (code === "weak_password") setErrors({ password: message ?? "Password too weak." });
      else if (code === "invalid_name") setErrors({ name: message ?? "Invalid name." });
      else if (code === "missing_fields") setErrors({ form: message ?? "Missing fields." });
      else setErrors({ form: message ?? "Could not create your account. Try again." });
      safeHaptic("err");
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
        setMode("signin");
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
          <StatusBar9to41
            title={
              mode === "landing"
                ? undefined
                : mode === "signin"
                  ? "Sign in"
                  : mode === "forgot"
                    ? "Reset password"
                    : signupStep < THESIS.length
                      ? "Why The Crew"
                      : "Make your account"
            }
          />
        </View>
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {mode === "landing" && (
            <LandingView
              colors={colors}
              submitting={submitting}
              error={errors.form}
              googleConfigured={googleAuth.configured}
              onApple={handleAppleSignIn}
              onGoogle={handleGoogleSignIn}
              onCreate={() => {
                setMode("signup");
                setSignupStep(0);
                setErrors({});
              }}
              onSignin={() => {
                setMode("signin");
                setErrors({});
              }}
            />
          )}

          {mode === "signin" && (
            <SignInView
              colors={colors}
              email={email}
              password={password}
              setEmail={setEmail}
              setPassword={setPassword}
              submitting={submitting}
              error={errors.form}
              onBack={goToLanding}
              onSubmit={handleSignIn}
              onForgot={() => {
                setForgotEmail(email);
                setForgotSent(false);
                setErrors({});
                setMode("forgot");
              }}
            />
          )}

          {mode === "forgot" && (
            <ForgotView
              colors={colors}
              email={forgotEmail}
              setEmail={setForgotEmail}
              submitting={submitting}
              error={errors.form}
              sent={forgotSent}
              onBack={() => {
                setMode("signin");
                setErrors({});
              }}
              onSubmit={handleForgot}
            />
          )}

          {mode === "signup" && signupStep < THESIS.length && (
            <ThesisStepView
              colors={colors}
              card={THESIS[signupStep]}
              step={signupStep}
              total={THESIS.length + 1}
              onBack={signupStep === 0 ? goToLanding : () => setSignupStep((s) => s - 1)}
              onNext={() => {
                // Fire-and-forget; never block step advancement on haptics.
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setSignupStep((s) => s + 1);
              }}
            />
          )}

          {mode === "signup" && signupStep === THESIS.length && (
            <SignUpFormView
              colors={colors}
              name={name}
              email={email}
              password={password}
              confirm={confirm}
              acceptedTerms={acceptedTerms}
              setName={setName}
              setEmail={setEmail}
              setPassword={setPassword}
              setConfirm={setConfirm}
              setAcceptedTerms={setAcceptedTerms}
              errors={errors}
              submitting={submitting}
              onBack={() => setSignupStep((s) => s - 1)}
              onSubmit={handleSignUp}
              step={signupStep}
              total={THESIS.length + 1}
            />
          )}

          <View style={{ paddingTop: 30 }}>
            <HairlineDivider />
            <Text style={[styles.footer, { color: colors.stone }]}>
              Built for Replit 10 Buildathon · Personal CRM for adult friendships
            </Text>
            <TouchableOpacity onPress={handleSeed} disabled={submitting} style={styles.demoBtn}>
              <Text style={[styles.demoText, { color: colors.stone }]}>
                Reviewer? Seed the demo account →
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

// ── Landing ─────────────────────────────────────────────────────────────────
function LandingView({
  colors,
  submitting,
  error,
  googleConfigured,
  onApple,
  onGoogle,
  onCreate,
  onSignin,
}: {
  colors: ReturnType<typeof useColors>;
  submitting: boolean;
  error?: string;
  googleConfigured: boolean;
  onApple: () => void;
  onGoogle: () => void;
  onCreate: () => void;
  onSignin: () => void;
}) {
  return (
    <>
      <View style={styles.brand}>
        <Text style={[styles.eyebrow, { color: colors.stone }]}>VOL. 01 — A FRIENDSHIP O.S.</Text>
        <Text style={[styles.title, { color: colors.paper }]}>The{"\n"}Crew.</Text>
        <Text style={[styles.tagline, { color: colors.stone }]}>
          Hall hours · Dunbar tiers · letterpress invites for the people who matter.
        </Text>
        <View style={{ height: 18 }} />
        <DottedDivider />
      </View>

      <View style={{ paddingTop: 24, gap: 20 }}>
        {THESIS.map((card) => (
          <View key={card.no} style={styles.heroCard}>
            <Eyebrow color={colors.terracotta}>{`${card.no} · ${card.eyebrow}`}</Eyebrow>
            <View style={{ height: 8 }} />
            <Text style={[styles.heroTitle, { color: colors.paper }]}>{card.title}</Text>
            <View style={{ height: 8 }} />
            <Text style={[styles.heroBody, { color: colors.paper }]}>{card.body}</Text>
            <View style={{ height: 10 }} />
            <View style={[styles.pullquote, { borderLeftColor: colors.terracotta }]}>
              <Text style={[styles.pullquoteText, { color: colors.paper }]}>{card.quote}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={{ paddingTop: 30 }}>
        <DottedDivider />
        <View style={{ height: 24 }} />

        {APPLE_AUTH_AVAILABLE ? (
          <View style={{ marginBottom: 12 }}>
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={
                AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
              }
              buttonStyle={
                AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
              }
              cornerRadius={0}
              style={styles.appleBtn}
              onPress={onApple}
            />
          </View>
        ) : null}

        <TouchableOpacity
          style={[
            styles.googleBtn,
            { borderColor: colors.paper, backgroundColor: colors.paper, opacity: googleConfigured ? 1 : 0.6 },
          ]}
          onPress={onGoogle}
          disabled={submitting}
          testID="login-google"
        >
          {submitting ? (
            <ActivityIndicator color={colors.ink} />
          ) : (
            <Text style={[styles.googleBtnText, { color: colors.ink }]}>
              CONTINUE WITH GOOGLE
            </Text>
          )}
        </TouchableOpacity>

        {error ? (
          <Text
            style={[
              styles.errorText,
              { color: colors.terracotta, marginTop: 10, textAlign: "center" },
            ]}
          >
            {error}
          </Text>
        ) : null}

        <View style={{ height: 22 }} />
        <View style={styles.orRow}>
          <View style={[styles.orLine, { backgroundColor: colors.ink2 }]} />
          <Text style={[styles.orLabel, { color: colors.stone }]}>OR</Text>
          <View style={[styles.orLine, { backgroundColor: colors.ink2 }]} />
        </View>
        <View style={{ height: 22 }} />

        <TouchableOpacity
          style={[styles.primaryBtn, { borderColor: colors.terracotta, backgroundColor: colors.terracotta }]}
          onPress={onCreate}
          testID="login-create-account"
        >
          <Text style={[styles.primaryBtnText, { color: colors.paper }]}>CREATE ACCOUNT →</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={onSignin} style={styles.secondaryBtn} testID="login-go-signin">
          <Text style={[styles.secondaryBtnText, { color: colors.terracotta }]}>
            I already have one → SIGN IN
          </Text>
        </TouchableOpacity>
      </View>
    </>
  );
}

// ── Sign in form ────────────────────────────────────────────────────────────
function SignInView({
  colors,
  email,
  password,
  setEmail,
  setPassword,
  submitting,
  error,
  onBack,
  onSubmit,
  onForgot,
}: {
  colors: ReturnType<typeof useColors>;
  email: string;
  password: string;
  setEmail: (v: string) => void;
  setPassword: (v: string) => void;
  submitting: boolean;
  error?: string;
  onBack: () => void;
  onSubmit: () => void;
  onForgot: () => void;
}) {
  return (
    <>
      <BackLink colors={colors} onPress={onBack} label="← BACK" />
      <View style={{ height: 12 }} />
      <Text style={[styles.title, { color: colors.paper, fontSize: 44, lineHeight: 46 }]}>
        Welcome back.
      </Text>
      <View style={{ height: 22 }} />
      <DottedDivider />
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
          onSubmitEditing={onSubmit}
          testID="login-password"
        />

        {error ? <Text style={[styles.errorText, { color: colors.terracotta }]}>{error}</Text> : null}

        <TouchableOpacity
          style={[styles.primaryBtn, { borderColor: colors.terracotta, backgroundColor: colors.terracotta, marginTop: 28 }]}
          onPress={onSubmit}
          disabled={submitting}
          testID="login-submit"
        >
          {submitting ? (
            <ActivityIndicator color={colors.paper} />
          ) : (
            <Text style={[styles.primaryBtnText, { color: colors.paper }]}>SIGN IN →</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={onForgot}
          style={styles.secondaryBtn}
          testID="login-forgot"
        >
          <Text style={[styles.secondaryBtnText, { color: colors.terracotta }]}>
            FORGOT YOUR PASSWORD?
          </Text>
        </TouchableOpacity>
      </View>
    </>
  );
}

// ── Forgot password ─────────────────────────────────────────────────────────
function ForgotView({
  colors,
  email,
  setEmail,
  submitting,
  error,
  sent,
  onBack,
  onSubmit,
}: {
  colors: ReturnType<typeof useColors>;
  email: string;
  setEmail: (v: string) => void;
  submitting: boolean;
  error?: string;
  sent: boolean;
  onBack: () => void;
  onSubmit: () => void;
}) {
  return (
    <>
      <BackLink colors={colors} onPress={onBack} label="← BACK TO SIGN IN" />
      <View style={{ height: 12 }} />
      <Text style={[styles.title, { color: colors.paper, fontSize: 44, lineHeight: 46 }]}>
        Forgot it?
      </Text>
      <View style={{ height: 14 }} />
      <Text style={[styles.tagline, { color: colors.stone }]}>
        Tell us the email on your account. If we recognize it, we'll send a link to set a new password. The link works once and expires in 30 minutes.
      </Text>
      <View style={{ height: 22 }} />
      <DottedDivider />

      {sent ? (
        <View style={styles.form}>
          <Text style={[styles.body, { color: colors.paper }]}>
            Check your inbox.
          </Text>
          <View style={{ height: 8 }} />
          <Text style={[styles.tagline, { color: colors.stone }]}>
            If <Text style={{ color: colors.paper }}>{email.trim()}</Text> matches an account, a reset link is on its way. It can take a minute or two — and remember to check spam.
          </Text>
          <TouchableOpacity
            style={[styles.primaryBtn, { borderColor: colors.terracotta, backgroundColor: colors.terracotta, marginTop: 28 }]}
            onPress={onBack}
            testID="forgot-done"
          >
            <Text style={[styles.primaryBtnText, { color: colors.paper }]}>BACK TO SIGN IN →</Text>
          </TouchableOpacity>
        </View>
      ) : (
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
            onSubmitEditing={onSubmit}
            testID="forgot-email"
          />

          {error ? <Text style={[styles.errorText, { color: colors.terracotta }]}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.primaryBtn, { borderColor: colors.terracotta, backgroundColor: colors.terracotta, marginTop: 28 }]}
            onPress={onSubmit}
            disabled={submitting}
            testID="forgot-submit"
          >
            {submitting ? (
              <ActivityIndicator color={colors.paper} />
            ) : (
              <Text style={[styles.primaryBtnText, { color: colors.paper }]}>SEND RESET LINK →</Text>
            )}
          </TouchableOpacity>
        </View>
      )}
    </>
  );
}

// ── Thesis step (during signup) ─────────────────────────────────────────────
function ThesisStepView({
  colors,
  card,
  step,
  total,
  onBack,
  onNext,
}: {
  colors: ReturnType<typeof useColors>;
  card: (typeof THESIS)[number];
  step: number;
  total: number;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <>
      <View style={styles.skipRow}>
        <BackLink colors={colors} onPress={onBack} label="← BACK" />
        <Text style={[styles.pageMark, { color: colors.stone }]}>
          PAGE {String(step + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
        </Text>
      </View>

      <View style={{ height: 28 }} />
      <Eyebrow color={colors.terracotta}>{`${card.no} · ${card.eyebrow}`}</Eyebrow>
      <View style={{ height: 14 }} />
      <Text style={[styles.stepTitle, { color: colors.paper }]}>{card.title}</Text>
      <View style={{ height: 18 }} />
      <DottedDivider />
      <View style={{ height: 18 }} />
      <Text style={[styles.body, { color: colors.paper }]}>{card.body}</Text>
      <View style={{ height: 22 }} />
      <View style={[styles.pullquote, { borderLeftColor: colors.terracotta }]}>
        <Text style={[styles.pullquoteText, { color: colors.paper }]}>{card.quote}</Text>
      </View>

      <View style={{ height: 36 }} />
      <View style={styles.dots}>
        {Array.from({ length: total }).map((_, i) => (
          <View
            key={i}
            style={[
              styles.dotMark,
              { backgroundColor: i === step ? colors.terracotta : colors.ink2 },
            ]}
          />
        ))}
      </View>
      <View style={{ height: 14 }} />
      <TouchableOpacity
        style={[styles.primaryBtn, { borderColor: colors.terracotta, backgroundColor: colors.terracotta }]}
        onPress={onNext}
        testID="signup-next"
      >
        <Text style={[styles.primaryBtnText, { color: colors.paper }]}>NEXT →</Text>
      </TouchableOpacity>
    </>
  );
}

// ── Signup form (final step) ────────────────────────────────────────────────
function SignUpFormView({
  colors,
  name,
  email,
  password,
  confirm,
  acceptedTerms,
  setName,
  setEmail,
  setPassword,
  setConfirm,
  setAcceptedTerms,
  errors,
  submitting,
  onBack,
  onSubmit,
  step,
  total,
}: {
  colors: ReturnType<typeof useColors>;
  name: string;
  email: string;
  password: string;
  confirm: string;
  acceptedTerms: boolean;
  setName: (v: string) => void;
  setEmail: (v: string) => void;
  setPassword: (v: string) => void;
  setConfirm: (v: string) => void;
  setAcceptedTerms: (v: boolean) => void;
  errors: FieldErrors;
  submitting: boolean;
  onBack: () => void;
  onSubmit: () => void;
  step: number;
  total: number;
}) {
  return (
    <>
      <View style={styles.skipRow}>
        <BackLink colors={colors} onPress={onBack} label="← BACK" />
        <Text style={[styles.pageMark, { color: colors.stone }]}>
          PAGE {String(step + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
        </Text>
      </View>

      <View style={{ height: 28 }} />
      <Eyebrow color={colors.terracotta}>04 · MAKE YOUR CREW</Eyebrow>
      <View style={{ height: 14 }} />
      <Text style={[styles.stepTitle, { color: colors.paper }]}>Make your account.</Text>
      <View style={{ height: 18 }} />
      <DottedDivider />

      <View style={styles.form}>
        <Eyebrow>YOUR NAME</Eyebrow>
        <TextInput
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          autoCorrect={false}
          placeholder="Tarik Moody"
          placeholderTextColor={colors.stone}
          style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
          testID="signup-name"
        />
        {errors.name ? <Text style={[styles.errorText, { color: colors.terracotta }]}>{errors.name}</Text> : null}

        <View style={{ height: 18 }} />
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
          testID="signup-email"
        />
        {errors.email ? <Text style={[styles.errorText, { color: colors.terracotta }]}>{errors.email}</Text> : null}

        <View style={{ height: 18 }} />
        <Eyebrow>PASSWORD</Eyebrow>
        <TextInput
          value={password}
          onChangeText={setPassword}
          onChange={(e) => {
            // iOS Strong Password / AutoFill sometimes writes to the native
            // input without firing onChangeText. Mirror the native event into
            // state so the suggested password actually lands in React.
            const next = e?.nativeEvent?.text;
            if (typeof next === "string" && next !== password) setPassword(next);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          textContentType="newPassword"
          autoComplete="password-new"
          passwordRules="minlength: 8;"
          placeholder="At least 8 characters"
          placeholderTextColor={colors.stone}
          style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
          testID="signup-password"
        />
        {errors.password ? <Text style={[styles.errorText, { color: colors.terracotta }]}>{errors.password}</Text> : null}

        <View style={{ height: 18 }} />
        <Eyebrow>CONFIRM PASSWORD</Eyebrow>
        <TextInput
          value={confirm}
          onChangeText={setConfirm}
          onChange={(e) => {
            const next = e?.nativeEvent?.text;
            if (typeof next === "string" && next !== confirm) setConfirm(next);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          textContentType="newPassword"
          autoComplete="password-new"
          passwordRules="minlength: 8;"
          placeholder="Once more"
          placeholderTextColor={colors.stone}
          style={[styles.input, { color: colors.paper, borderBottomColor: colors.ink2 }]}
          onSubmitEditing={onSubmit}
          testID="signup-confirm"
        />
        {errors.confirm ? <Text style={[styles.errorText, { color: colors.terracotta }]}>{errors.confirm}</Text> : null}

        {errors.form ? (
          <Text style={[styles.errorText, { color: colors.terracotta, marginTop: 12 }]}>{errors.form}</Text>
        ) : null}

        <View style={{ height: 22 }} />
        <TouchableOpacity
          onPress={() => setAcceptedTerms(!acceptedTerms)}
          activeOpacity={0.7}
          style={styles.termsRow}
          testID="signup-terms"
          accessibilityRole="checkbox"
          accessibilityState={{ checked: acceptedTerms }}
        >
          <View
            style={[
              styles.checkbox,
              {
                borderColor: errors.terms ? colors.terracotta : colors.stone,
                backgroundColor: acceptedTerms ? colors.terracotta : "transparent",
              },
            ]}
          >
            {acceptedTerms ? (
              <Text style={[styles.checkmark, { color: colors.paper }]}>✓</Text>
            ) : null}
          </View>
          <Text style={[styles.termsText, { color: colors.stone }]}>
            I agree to keep this place small, intentional, and ours — and accept The Crew's terms of use.
          </Text>
        </TouchableOpacity>
        {errors.terms ? (
          <Text style={[styles.errorText, { color: colors.terracotta }]}>{errors.terms}</Text>
        ) : null}

        <TouchableOpacity
          style={[styles.primaryBtn, { borderColor: colors.terracotta, backgroundColor: colors.terracotta, marginTop: 18 }]}
          onPress={onSubmit}
          disabled={submitting}
          testID="signup-submit"
        >
          {submitting ? (
            <ActivityIndicator color={colors.paper} />
          ) : (
            <Text style={[styles.primaryBtnText, { color: colors.paper }]}>CREATE MY CREW →</Text>
          )}
        </TouchableOpacity>
      </View>
    </>
  );
}

function BackLink({
  colors,
  onPress,
  label,
}: {
  colors: ReturnType<typeof useColors>;
  onPress: () => void;
  label: string;
}) {
  return (
    <TouchableOpacity onPress={onPress} hitSlop={12} testID="login-back">
      <Text style={[styles.backLink, { color: colors.stone }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 28, paddingBottom: 40, paddingTop: 32 },
  brand: { gap: 10, paddingTop: 24 },
  eyebrow: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.8 },
  title: { fontSize: 64, fontFamily: SERIF, letterSpacing: -1.5, lineHeight: 64 },
  tagline: { fontSize: 14, fontFamily: SERIF, fontStyle: "italic", lineHeight: 20, marginTop: 6 },

  heroCard: { paddingVertical: 4 },
  heroTitle: { fontSize: 22, fontFamily: SERIF, letterSpacing: -0.4, lineHeight: 26 },
  heroBody: { fontSize: 14, fontFamily: SERIF, lineHeight: 20 },

  form: { paddingTop: 24 },
  input: {
    fontSize: 17,
    fontFamily: SERIF,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 6,
  },
  errorText: {
    fontSize: 12,
    fontFamily: SERIF_ITALIC,
    marginTop: 6,
  },
  fineprint: {
    fontSize: 11,
    fontFamily: SERIF_ITALIC,
    lineHeight: 16,
    marginTop: 22,
    textAlign: "center",
  },

  primaryBtn: {
    paddingVertical: 16,
    borderWidth: 1,
    alignItems: "center",
  },
  primaryBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.8 },

  secondaryBtn: { paddingVertical: 16, alignItems: "center", marginTop: 4 },
  secondaryBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.6 },
  appleBtn: { height: 50, width: "100%" },
  googleBtn: {
    paddingVertical: 14,
    borderWidth: 1,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
  },
  googleBtnText: { fontSize: 11, fontFamily: INTER_SB, letterSpacing: 1.8 },
  orRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth },
  orLabel: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },

  demoBtn: { paddingVertical: 14, alignItems: "center" },
  demoText: { fontSize: 12, fontFamily: SERIF_ITALIC, textAlign: "center" },

  footer: {
    fontSize: 10,
    fontFamily: INTER_SB,
    letterSpacing: 1.4,
    textAlign: "center",
    paddingTop: 18,
  },

  skipRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 4,
  },
  pageMark: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  backLink: { fontSize: 10, fontFamily: INTER_SB, letterSpacing: 1.6 },
  stepTitle: { fontSize: 38, fontFamily: SERIF, letterSpacing: -0.8, lineHeight: 42 },
  body: { fontSize: 16, fontFamily: SERIF, lineHeight: 24 },
  pullquote: { borderLeftWidth: 3, paddingLeft: 14, paddingVertical: 4 },
  pullquoteText: { fontSize: 16, fontFamily: SERIF_ITALIC, lineHeight: 22 },

  dots: { flexDirection: "row", gap: 6, alignSelf: "center" },
  dotMark: { width: 6, height: 6, borderRadius: 3 },

  termsRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 4 },
  checkbox: {
    width: 20,
    height: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  checkmark: { fontSize: 14, fontFamily: INTER_SB, lineHeight: 16 },
  termsText: { flex: 1, fontSize: 12, fontFamily: SERIF_ITALIC, lineHeight: 18 },
});
