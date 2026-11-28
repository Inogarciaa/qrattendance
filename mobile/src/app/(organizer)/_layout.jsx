import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, fonts, radius, shadow } from "../../theme/tokens";

export default function OrganizerLayout() {
  const insets = useSafeAreaInsets();
  const bottomInset = insets.bottom > 0 ? insets.bottom : 8;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: [
          styles.tabBar,
          {
            bottom: bottomInset,
          },
        ],
        tabBarItemStyle: styles.tabItem,
        tabBarLabelStyle: styles.tabLabel,
      }}
    >
      <Tabs.Screen
        name="events"
        options={{
          title: "Events",
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <Ionicons
                name={focused ? "calendar" : "calendar-outline"}
                size={20}
                color={focused ? colors.brand : color}
              />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="code"
        options={{
          title: "Event QR",
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <Ionicons
                name={focused ? "qr-code" : "qr-code-outline"}
                size={20}
                color={focused ? colors.brand : color}
              />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="scan"
        options={{
          title: "Scan",
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <Ionicons
                name={focused ? "scan" : "scan-outline"}
                size={20}
                color={focused ? colors.brand : color}
              />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <Ionicons
                name={focused ? "person" : "person-outline"}
                size={20}
                color={focused ? colors.brand : color}
              />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    position: "absolute",
    left: 20,
    right: 20,
    height: 64,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderTopWidth: 0,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 6,
    ...shadow.tabBar,
    elevation: 8,
  },
  tabItem: {
    paddingVertical: 2,
  },
  iconWrap: {
    width: 36,
    height: 28,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  iconWrapActive: {
    backgroundColor: colors.brandSoft,
  },
  tabLabel: {
    fontFamily: fonts.medium,
    fontSize: 10.5,
    marginTop: 1,
  },
});
