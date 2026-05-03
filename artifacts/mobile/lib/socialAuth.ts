// Mobile-side helpers for Sign in with Apple and Google.
//
// Apple uses the native dialog via `expo-apple-authentication` (iOS only).
// Google uses `expo-auth-session/providers/google` which works in Expo Go,
// dev builds, and the web bundle. Both flows ultimately hand a verified
// ID token to our API server, which is the only thing it trusts.
import { Platform } from "react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Google from "expo-auth-session/providers/google";
import * as WebBrowser from "expo-web-browser";

WebBrowser.maybeCompleteAuthSession();

export const APPLE_AUTH_AVAILABLE = Platform.OS === "ios";

export interface AppleSignInResult {
  identityToken: string;
  fullName: string | null;
}

export async function appleSignIn(): Promise<AppleSignInResult | null> {
  if (!APPLE_AUTH_AVAILABLE) return null;
  // Defensive double-check — older devices and the simulator without an
  // Apple ID can't complete the flow.
  const supported = await AppleAuthentication.isAvailableAsync();
  if (!supported) return null;
  const cred = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
  });
  if (!cred.identityToken) return null;
  const name = cred.fullName
    ? [cred.fullName.givenName, cred.fullName.familyName].filter(Boolean).join(" ")
    : "";
  return {
    identityToken: cred.identityToken,
    fullName: name.trim() || null,
  };
}

// ── Google ────────────────────────────────────────────────────────────────
// We read the per-platform OAuth client IDs from EXPO_PUBLIC_* env vars so
// the same bundle works across iOS / Android / Web without rebuilding. If
// none are configured the hook still loads but `promptAsync` returns null
// and the caller surfaces a clear "not configured" message.
export interface UseGoogleAuth {
  ready: boolean;
  configured: boolean;
  promptAsync: () => Promise<{ idToken: string } | null>;
}

// `expo-auth-session/providers/google` throws synchronously inside its hook
// when the platform's client ID is missing (e.g. on web with no
// EXPO_PUBLIC_GOOGLE_AUTH_WEB_CLIENT_ID), which crashes the whole app at
// the root error boundary. Decide once at module load whether the hook is
// safe to call so we can swap in a no-op implementation otherwise. This
// keeps the hook call site stable (Rules of Hooks) without forcing the
// caller to hard-code platform branches.
const PLATFORM_GOOGLE_CLIENT_ID =
  Platform.OS === "web"
    ? process.env.EXPO_PUBLIC_GOOGLE_AUTH_WEB_CLIENT_ID
    : Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_GOOGLE_AUTH_IOS_CLIENT_ID
      : process.env.EXPO_PUBLIC_GOOGLE_AUTH_ANDROID_CLIENT_ID;

const ANY_GOOGLE_CLIENT_ID_CONFIGURED = Boolean(
  process.env.EXPO_PUBLIC_GOOGLE_AUTH_WEB_CLIENT_ID ||
    process.env.EXPO_PUBLIC_GOOGLE_AUTH_IOS_CLIENT_ID ||
    process.env.EXPO_PUBLIC_GOOGLE_AUTH_ANDROID_CLIENT_ID,
);

function useGoogleAuthConfigured(): UseGoogleAuth {
  const [request, response, prompt] = Google.useIdTokenAuthRequest({
    clientId: process.env.EXPO_PUBLIC_GOOGLE_AUTH_WEB_CLIENT_ID,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_AUTH_IOS_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_AUTH_ANDROID_CLIENT_ID,
  });

  return {
    ready: Boolean(request),
    configured: true,
    promptAsync: async () => {
      const result = await prompt();
      if (result?.type !== "success") return null;
      // expo-auth-session populates either `params.id_token` (id-token flow)
      // or `authentication?.idToken` depending on the provider. We asked for
      // the id-token flow so the former is canonical, but defend against the
      // latter shape anyway.
      const idToken =
        (result.params as { id_token?: string } | undefined)?.id_token ??
        (response as { authentication?: { idToken?: string } } | null)
          ?.authentication?.idToken;
      if (!idToken) return null;
      return { idToken };
    },
  };
}

function useGoogleAuthUnconfigured(): UseGoogleAuth {
  return {
    ready: false,
    configured: ANY_GOOGLE_CLIENT_ID_CONFIGURED,
    promptAsync: async () => null,
  };
}

export const useGoogleAuth: () => UseGoogleAuth = PLATFORM_GOOGLE_CLIENT_ID
  ? useGoogleAuthConfigured
  : useGoogleAuthUnconfigured;
