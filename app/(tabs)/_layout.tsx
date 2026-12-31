import { AnimatedTabBar } from "@/components/AnimatedTabBar";
import { HeaderVisibilityProvider } from "@/contexts/HeaderVisibilityContext";
import { TabBarVisibilityProvider } from "@/contexts/TabBarVisibilityContext";
import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";

export default function TabLayout() {
  return (
    <HeaderVisibilityProvider>
      <TabBarVisibilityProvider>
        <Tabs
          tabBar={(props) => <AnimatedTabBar {...props} />}
          screenOptions={{
            headerShown: false,
          }}
        >
          <Tabs.Screen
            name="index"
            options={{
              href: null,
            }}
          />
          <Tabs.Screen
            name="listen"
            options={{
              title: "Browse",
              tabBarIcon: ({ color, size, focused }) => (
                <Ionicons
                  name={focused ? "book" : "book-outline"}
                  size={size}
                  color={color}
                />
              ),
            }}
          />
          <Tabs.Screen
            name="live"
            options={{
              title: "Live",
              tabBarIcon: ({ color, size, focused }) => (
                <Ionicons
                  name={focused ? "radio" : "radio-outline"}
                  size={size}
                  color={color}
                />
              ),
            }}
          />
          <Tabs.Screen
            name="history"
            options={{
              title: "History",
              tabBarIcon: ({ color, size, focused }) => (
                <Ionicons
                  name={focused ? "list" : "list-outline"}
                  size={size}
                  color={color}
                />
              ),
            }}
          />
          <Tabs.Screen
            name="downloads"
            options={{
              title: "Downloads",
              tabBarIcon: ({ color, size, focused }) => (
                <Ionicons
                  name={focused ? "download" : "download-outline"}
                  size={size}
                  color={color}
                />
              ),
            }}
          />
          <Tabs.Screen
            name="player"
            options={{
              href: null,
              title: "Player",
            }}
          />
        </Tabs>
      </TabBarVisibilityProvider>
    </HeaderVisibilityProvider>
  );
}
