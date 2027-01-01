import { useOffline } from "@/contexts/OfflineContext";
import { Redirect } from "expo-router";
import { View } from "react-native";

export default function IndexRedirect() {
  const { isOffline, hasCheckedInitially } = useOffline();

  if (!hasCheckedInitially) {
    return <View className="flex-1 bg-[#fcfaf5]" />;
  }

  return <Redirect href={isOffline ? "/downloads" : "/listen"} />;
}
