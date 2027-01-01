import { useOffline } from "@/contexts/OfflineContext";
import { Redirect } from "expo-router";
import { View } from "react-native";

export default function IndexRedirect() {
  const { isOffline, hasCheckedInitially } = useOffline();

  // Hold on the splash-colored screen until the first connectivity check
  // finishes so offline starts go straight to Downloads without loading Browse.
  if (!hasCheckedInitially) {
    return <View className="flex-1 bg-[#fcfaf5]" />;
  }

  return <Redirect href={isOffline ? "/(tabs)/downloads" : "/(tabs)/listen"} />;
}
