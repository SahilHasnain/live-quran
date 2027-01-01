import { OFFLINE_BANNER_HEIGHT, useOffline } from "@/contexts/OfflineContext";
import { MaterialIcons } from "@expo/vector-icons";
import React from "react";
import { Platform, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function OfflineBanner() {
  const { isOffline } = useOffline();
  const insets = useSafeAreaInsets();

  if (!isOffline) return null;

  return (
    <View
      pointerEvents="none"
      accessibilityRole="alert"
      accessibilityLabel="You are offline. Streaming audio requires an internet connection."
      style={{
        position: "absolute",
        top: insets.top,
        left: 0,
        right: 0,
        zIndex: 999,
        backgroundColor: "#17130b",
        borderBottomWidth: 1,
        borderBottomColor: "rgba(227, 188, 112, 0.35)",
        ...Platform.select({
          ios: {
            shadowColor: "#000000",
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.18,
            shadowRadius: 3,
          },
          android: {
            elevation: 999,
          },
          default: {},
        }),
      }}
    >
      <View
        style={{ height: OFFLINE_BANNER_HEIGHT }}
        className="flex-row items-center justify-center px-4 gap-2"
      >
        <MaterialIcons name="wifi-off" size={15} color="#e3bc70" />
        <Text className="text-xs font-semibold text-white" numberOfLines={1}>
          You&apos;re offline
        </Text>
        <Text className="text-xs text-white/70" numberOfLines={1}>
          • Streaming needs internet
        </Text>
      </View>
    </View>
  );
}
