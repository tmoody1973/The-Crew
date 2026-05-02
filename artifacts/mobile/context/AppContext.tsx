import React, { createContext, useContext, useState, useCallback } from "react";

export interface AppUser {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
}

interface AppContextValue {
  userId: number;
  user: AppUser;
  setUser: (user: AppUser) => void;
}

const DEFAULT_USER: AppUser = {
  id: 1,
  name: "Tarik Moody",
  email: "tarik@thecrew.app",
  phone: "+14145550001",
};

const AppContext = createContext<AppContextValue>({
  userId: 1,
  user: DEFAULT_USER,
  setUser: () => {},
});

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<AppUser>(DEFAULT_USER);

  const setUser = useCallback((u: AppUser) => {
    setUserState(u);
  }, []);

  return (
    <AppContext.Provider value={{ userId: user.id, user, setUser }}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext() {
  return useContext(AppContext);
}
