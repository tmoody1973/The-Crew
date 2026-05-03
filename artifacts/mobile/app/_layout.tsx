import {
  EBGaramond_400Regular,
  EBGaramond_400Regular_Italic,
  EBGaramond_600SemiBold,
} from "@expo-google-fonts/eb-garamond";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { RitualRemindersHost } from "@/components/RitualRemindersHost";
import { CrewHostRemindersHost } from "@/components/CrewHostRemindersHost";
import { AppProvider, useAppContext } from "@/context/AppContext";
import { useColors } from "@/hooks/useColors";
import { setBaseUrl } from "@workspace/api-client-react";

setBaseUrl(`https://${process.env.EXPO_PUBLIC_DOMAIN}`);

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, isAuthLoading } = useAppContext();
  const segments = useSegments();
  const router = useRouter();
  const colors = useColors();

  useEffect(() => {
    if (isAuthLoading) return;
    const inAuthScreen = segments[0] === "login";
    const inPublicRoute = segments[0] === "r"; // Public RSVP route stays accessible
    if (!user && !inAuthScreen && !inPublicRoute) {
      router.replace("/login");
    } else if (user && inAuthScreen) {
      router.replace("/(tabs)");
    }
  }, [user, isAuthLoading, segments, router]);

  if (isAuthLoading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  return <>{children}</>;
}

function RootLayoutNav() {
  const colors = useColors();
  return (
    <Stack
      screenOptions={{
        headerBackTitle: "Back",
        headerStyle: { backgroundColor: colors.ink },
        headerTintColor: colors.paper,
        contentStyle: { backgroundColor: colors.ink },
        headerTitleStyle: { color: colors.paper },
      }}
    >
      <Stack.Screen name="login" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="contact/new" options={{ presentation: "modal" }} />
      <Stack.Screen name="contact/[id]" options={{}} />
      <Stack.Screen name="hang/new" options={{ presentation: "modal" }} />
      <Stack.Screen name="hang/[id]" options={{}} />
      <Stack.Screen name="hang/[id]/recap" options={{ presentation: "modal" }} />
      <Stack.Screen name="hang/[id]/reply/[contactId]" options={{ presentation: "modal" }} />
      <Stack.Screen name="hang/[id]/voice-memo" options={{ presentation: "modal" }} />
      <Stack.Screen name="r/[token]" options={{ headerShown: false }} />
      <Stack.Screen name="contacts" options={{ presentation: "card" }} />
      <Stack.Screen name="drift" options={{ presentation: "card" }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="paywall" options={{ presentation: "modal", headerShown: false }} />
      <Stack.Screen name="integrations" options={{ presentation: "card" }} />
      <Stack.Screen name="grow/onboarding" options={{ headerShown: false, presentation: "card" }} />
      <Stack.Screen name="grow/prospects" options={{ presentation: "card" }} />
      <Stack.Screen name="grow/prospect/new" options={{ presentation: "modal" }} />
      <Stack.Screen name="grow/prospect/[id]" options={{}} />
      <Stack.Screen name="grow/bridges" options={{ presentation: "card" }} />
      <Stack.Screen name="grow/bridge/[id]" options={{}} />
      <Stack.Screen name="grow/regulars" options={{ presentation: "card" }} />
      <Stack.Screen name="grow/regular/[id]" options={{}} />
      <Stack.Screen name="grow/audience" options={{ presentation: "card" }} />
      <Stack.Screen name="crew/new" options={{ presentation: "modal" }} />
      <Stack.Screen name="crew/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="loneliness/checkin" options={{ presentation: "modal" }} />
      <Stack.Screen name="loneliness/baseline" options={{ presentation: "card" }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    EBGaramond_400Regular,
    EBGaramond_400Regular_Italic,
    EBGaramond_600SemiBold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <AppProvider>
          <QueryClientProvider client={queryClient}>
            <GestureHandlerRootView>
              <KeyboardProvider>
                <StatusBar style="light" />
                <AuthGate>
                  <RitualRemindersHost />
                  <CrewHostRemindersHost />
                  <RootLayoutNav />
                </AuthGate>
              </KeyboardProvider>
            </GestureHandlerRootView>
          </QueryClientProvider>
        </AppProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
