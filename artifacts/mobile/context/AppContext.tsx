import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import {
  setAuthTokenGetter,
  login as apiLogin,
  signup as apiSignup,
  signInWithGoogle as apiSignInWithGoogle,
  signInWithApple as apiSignInWithApple,
  getMe,
  type AuthUser,
} from "@workspace/api-client-react";

const TOKEN_KEY = "thecrew.session.token";

async function storeGet(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

async function storeSet(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // ignore
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function storeDelete(key: string): Promise<void> {
  if (Platform.OS === "web") {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // ignore
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

interface AppContextValue {
  userId: number | null;
  user: AuthUser | null;
  isAuthLoading: boolean;
  isProActive: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signInWithGoogleToken: (idToken: string) => Promise<void>;
  signInWithAppleToken: (idToken: string, name?: string | null) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AppContext = createContext<AppContextValue>({
  userId: null,
  user: null,
  isAuthLoading: true,
  isProActive: false,
  signIn: async () => {},
  signUp: async () => {},
  signInWithGoogleToken: async () => {},
  signInWithAppleToken: async () => {},
  signOut: async () => {},
  refreshUser: async () => {},
});

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const tokenRef = useRef<string | null>(null);

  // Wire the auth token getter once on mount so all generated client calls get Authorization
  useEffect(() => {
    setAuthTokenGetter(() => tokenRef.current);
    return () => setAuthTokenGetter(null);
  }, []);

  // Bootstrap session from secure storage
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const stored = await storeGet(TOKEN_KEY);
        if (stored) {
          tokenRef.current = stored;
          try {
            const me = await getMe();
            if (mounted) setUser(me);
          } catch {
            // Token expired/invalid — clear it
            tokenRef.current = null;
            await storeDelete(TOKEN_KEY);
          }
        }
      } finally {
        if (mounted) setIsAuthLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await apiLogin({ email, password });
    tokenRef.current = result.token;
    await storeSet(TOKEN_KEY, result.token);
    setUser(result.user);
  }, []);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    const result = await apiSignup({ name, email, password });
    tokenRef.current = result.token;
    await storeSet(TOKEN_KEY, result.token);
    setUser(result.user);
  }, []);

  const signInWithGoogleToken = useCallback(async (idToken: string) => {
    const result = await apiSignInWithGoogle({ idToken });
    tokenRef.current = result.token;
    await storeSet(TOKEN_KEY, result.token);
    setUser(result.user);
  }, []);

  const signInWithAppleToken = useCallback(
    async (idToken: string, name?: string | null) => {
      const result = await apiSignInWithApple({
        idToken,
        ...(name ? { name } : {}),
      });
      tokenRef.current = result.token;
      await storeSet(TOKEN_KEY, result.token);
      setUser(result.user);
    },
    [],
  );

  const signOut = useCallback(async () => {
    tokenRef.current = null;
    await storeDelete(TOKEN_KEY);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const me = await getMe();
      setUser(me);
    } catch {
      // Token invalid — sign out
      await signOut();
    }
  }, [signOut]);

  return (
    <AppContext.Provider
      value={{
        userId: user?.id ?? null,
        user,
        isAuthLoading,
        isProActive: user?.proSubscriptionActive ?? false,
        signIn,
        signUp,
        signInWithGoogleToken,
        signInWithAppleToken,
        signOut,
        refreshUser,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext() {
  return useContext(AppContext);
}
