import { Tabs } from "expo-router";
import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import { INTER_SB, SERIF } from "@/constants/fonts";

interface IconProps {
  glyph: string;
  active: boolean;
  serif?: boolean;
}

function TextGlyph({ glyph, active, serif }: IconProps) {
  const colors = useColors();
  return (
    <Text
      style={{
        fontSize: 18,
        fontFamily: serif ? SERIF : INTER_SB,
        color: active ? colors.terracotta : colors.stone,
        lineHeight: 22,
      }}
    >
      {glyph}
    </Text>
  );
}

function TabLabel({ children, active }: { children: string; active: boolean }) {
  const colors = useColors();
  return (
    <Text
      style={{
        fontSize: 10,
        fontFamily: SERIF,
        letterSpacing: 1.4,
        color: active ? colors.terracotta : colors.stone,
        marginTop: 2,
      }}
    >
      {children}
    </Text>
  );
}

export default function TabLayout() {
  const colors = useColors();
  const isWeb = Platform.OS === "web";

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.terracotta,
        tabBarInactiveTintColor: colors.stone,
        tabBarShowLabel: false,
        tabBarStyle: {
          backgroundColor: colors.ink,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.ink2,
          elevation: 0,
          height: isWeb ? 72 : 84,
          paddingTop: 10,
        },
        tabBarBackground: () => (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.ink }]} />
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Crew",
          tabBarIcon: ({ focused }) => (
            <View style={styles.iconWrap}>
              <TextGlyph glyph="C" active={focused} serif />
              <TabLabel active={focused}>CREW</TabLabel>
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="plan"
        options={{
          title: "Plan",
          tabBarIcon: ({ focused }) => (
            <View style={styles.iconWrap}>
              <TextGlyph glyph="+" active={focused} serif />
              <TabLabel active={focused}>PLAN</TabLabel>
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="recap"
        options={{
          title: "Recap",
          tabBarIcon: ({ focused }) => (
            <View style={styles.iconWrap}>
              <TextGlyph glyph="◆" active={focused} serif />
              <TabLabel active={focused}>RECAP</TabLabel>
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="grow"
        options={{
          title: "Grow",
          tabBarIcon: ({ focused }) => (
            <View style={styles.iconWrap}>
              <TextGlyph glyph="✱" active={focused} />
              <TabLabel active={focused}>GROW</TabLabel>
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="set"
        options={{
          title: "Set",
          tabBarIcon: ({ focused }) => (
            <View style={styles.iconWrap}>
              <TextGlyph glyph="≡" active={focused} />
              <TabLabel active={focused}>SET</TabLabel>
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    alignItems: "center",
    justifyContent: "center",
    width: 64,
  },
});
