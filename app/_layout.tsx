import { AutoplayController } from "@/components/AutoplayController";
import { OfflineBanner } from "@/components/OfflineBanner";
import { OfflineProvider } from "@/contexts/OfflineContext";
import { TrackPlayerProvider } from "@/contexts/TrackPlayerContext";
import { Stack } from "expo-router";
import "../global.css";
import { GestureHandlerRootView } from "react-native-gesture-handler";

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <OfflineProvider>
        <TrackPlayerProvider>
          <Stack screenOptions={{ headerShown: false }} />
          <AutoplayController />
        </TrackPlayerProvider>
        <OfflineBanner />
      </OfflineProvider>
    </GestureHandlerRootView>
  );
}
