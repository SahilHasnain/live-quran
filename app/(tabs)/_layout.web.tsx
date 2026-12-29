import { HeaderVisibilityProvider } from "@/contexts/HeaderVisibilityContext";
import { TabBarVisibilityProvider } from "@/contexts/TabBarVisibilityContext";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { Slot, usePathname, useRouter, type Href } from "expo-router";
import React, { useEffect, useState, type ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

const NAV_ITEMS: {
  href: string;
  label: string;
  icon: IoniconName;
  iconOutline: IoniconName;
}[] = [
  {
    href: "/listen",
    label: "Browse",
    icon: "book",
    iconOutline: "book-outline",
  },
  {
    href: "/live",
    label: "Live",
    icon: "radio",
    iconOutline: "radio-outline",
  },
  {
    href: "/history",
    label: "History",
    icon: "list",
    iconOutline: "list-outline",
  },
  {
    href: "/downloads",
    label: "Downloads",
    icon: "download",
    iconOutline: "download-outline",
  },
];

const SIDEBAR_COLLAPSED_KEY = "live-quran:web-sidebar-collapsed";

export default function TabLayoutWeb() {
  const pathname = usePathname();
  const router = useRouter();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedValue = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    setIsSidebarCollapsed(savedValue === "true");
  }, []);

  const toggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      }
      return next;
    });
  };

  return (
    <HeaderVisibilityProvider>
      <TabBarVisibilityProvider>
        <View className="flex-1 bg-[#fcfaf5]">
          <View className="absolute inset-0 bg-[#fcfaf5]" />
          <View className="absolute -left-24 top-[-80px] h-[360px] w-[360px] rounded-full bg-gold-400/10" />
          <View className="absolute right-[-120px] top-[10%] h-[460px] w-[460px] rounded-full bg-amber-400/5" />
          <View className="absolute bottom-[-140px] left-[20%] h-[400px] w-[400px] rounded-full bg-gold-500/10" />

          <View className="flex-1 flex-row px-6 py-6">
            <View
              className={`mr-6 overflow-hidden rounded-[28px] border border-black/10 bg-white/90 ${
                isSidebarCollapsed ? "w-[96px]" : "w-[280px]"
              }`}
            >
              <View
                className={`border-b border-black/10 pb-6 pt-7 ${
                  isSidebarCollapsed ? "px-3" : "px-6"
                }`}
              >
                <View className="mb-4 flex-row items-center justify-between">
                  <View className="h-12 w-12 items-center justify-center rounded-2xl bg-gold-500/15">
                    <Ionicons name="book" size={24} color="#a4772f" />
                  </View>
                  <Pressable
                    onPress={toggleSidebar}
                    className="h-10 w-10 items-center justify-center rounded-xl bg-black/5"
                  >
                    <MaterialIcons
                      name={
                        isSidebarCollapsed
                          ? "keyboard-double-arrow-right"
                          : "keyboard-double-arrow-left"
                      }
                      size={20}
                      color="#665f52"
                    />
                  </Pressable>
                </View>
                {!isSidebarCollapsed && (
                  <Text className="text-2xl font-bold text-[#17130b]">
                    Quran Audio
                  </Text>
                )}
              </View>

              <View
                className={`${isSidebarCollapsed ? "px-2 py-4" : "px-4 py-4"}`}
              >
                {NAV_ITEMS.map((item) => {
                  const isActive =
                    pathname === item.href ||
                    pathname === `/(tabs)${item.href}`;

                  return (
                    <Pressable
                      key={item.href}
                      onPress={() => router.push(item.href as Href)}
                      className={`mb-2 flex-row items-center rounded-2xl ${
                        isSidebarCollapsed
                          ? "justify-center px-2 py-3"
                          : "px-4 py-4"
                      } ${
                        isActive
                          ? "bg-gold-500/15 border border-gold-400/30"
                          : "border border-transparent bg-transparent"
                      }`}
                    >
                      <View
                        className={`items-center justify-center rounded-xl ${
                          isSidebarCollapsed ? "h-12 w-12" : "mr-4 h-11 w-11"
                        } ${isActive ? "bg-gold-400/15" : "bg-black/5"}`}
                      >
                        <Ionicons
                          name={isActive ? item.icon : item.iconOutline}
                          size={22}
                          color={isActive ? "#a4772f" : "#8b8375"}
                        />
                      </View>
                      {!isSidebarCollapsed && (
                        <View className="flex-1">
                          <Text
                            className={`text-base font-semibold ${
                              isActive ? "text-[#17130b]" : "text-[#665f52]"
                            }`}
                          >
                            {item.label}
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View className="flex-1 overflow-hidden rounded-[32px] border border-black/10 bg-white/70">
              <View style={{ flex: 1 }}>
                <Slot />
              </View>
            </View>
          </View>
        </View>
      </TabBarVisibilityProvider>
    </HeaderVisibilityProvider>
  );
}
