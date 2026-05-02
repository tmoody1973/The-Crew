import { Tabs } from "expo-router";
import React from "react";
import { Platform, StyleSheet, View } from "react-native";

import { PT } from "@/components/PT";
import { useColors } from "@/hooks/useColors";

/**
 * Print-style flat tab bar: ink background, single ink-2 hairline on top,
 * monoglyph text icons (C / + / ◆ / ≡), uppercase Inter labels.
 * Active label = terracotta, inactive = stone. No blur, no fancy chrome.
 */

interface TabIconProps {
  glyph: string;
  label: string;
  focused: boolean;
}

function TabIcon({ glyph, label, focused }: TabIconProps) {
  const colors = useColors();
  const tint = focused ? colors.terracotta : colors.stone;
  return (
    <View style={styles.tabItem}>
      <PT preset="serifTitle" color={tint} style={styles.glyph}>
        {glyph}
      </PT>
      <PT preset="meta" color={tint} style={styles.label}>
        {label}
      </PT>
    </View>
  );
}

export default function TabLayout() {
  const colors = useColors();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: {
          backgroundColor: colors.ink,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.ink2,
          elevation: 0,
          shadowOpacity: 0,
          height: Platform.OS === "ios" ? 84 : 64,
          paddingTop: 8,
          paddingBottom: Platform.OS === "ios" ? 28 : 8,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon glyph="C" label="Crew" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="hangs"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon glyph="+" label="Plan" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="venues"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon glyph="◆" label="Recap" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          tabBarIcon: ({ focused }) => <TabIcon glyph="≡" label="Set" focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabItem: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    width: 60,
  },
  glyph: {
    fontSize: 18,
    lineHeight: 22,
  },
  label: {
    fontSize: 10,
  },
});
