import { colors } from "@/constants/theme";
import {
  OFFLINE_BANNER_GAP,
  OFFLINE_BANNER_HEIGHT,
  useOffline,
} from "@/contexts/OfflineContext";
import { useTabBarVisibility } from "@/contexts/TabBarVisibilityContext";
import { useTrackPlayer } from "@/contexts/TrackPlayerContext";
import {
  formatDuration,
  getAudioViewUrl,
  getThumbnailUrl,
} from "@/services/appwrite";
import { downloadManager } from "@/services/downloadManager";
import { MaterialIcons } from "@expo/vector-icons";
import TrackPlayer, {
  useProgress,
} from "@weights-ai/react-native-track-player";
import { Image } from "expo-image";
import {
  Redirect,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
  type Href,
} from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  ToastAndroid,
  TouchableOpacity,
  View,
  type GestureResponderEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const DEFAULT_RETURN_ROUTE = "/(tabs)/listen" as Href;
const RETURN_ROUTES: Record<string, Href> = {
  "/listen": DEFAULT_RETURN_ROUTE,
  "/live": "/(tabs)/live" as Href,
  "/history": "/(tabs)/history" as Href,
  "/downloads": "/(tabs)/downloads" as Href,
};

export default function PlayerScreen() {
  const insets = useSafeAreaInsets();
  const { isOffline } = useOffline();
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const returnHref =
    (typeof from === "string" ? RETURN_ROUTES[from] : undefined) ??
    DEFAULT_RETURN_ROUTE;
  const { showTabBar } = useTabBarVisibility();
  const [seekBarWidth, setSeekBarWidth] = useState(0);
  const progress = useProgress(250);
  const {
    currentTrack,
    isBrowsePlaying,
    isBrowseBuffering,
    pauseBrowse,
    play,
    isAutoplay,
    setIsAutoplay,
    currentMode,
  } = useTrackPlayer();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [isDownloaded, setIsDownloaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      showTabBar();
    }, [showTabBar]),
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!currentTrack) {
        setIsDownloaded(false);
        return;
      }

      void downloadManager.initialize().then(() => {
        if (active) {
          setIsDownloaded(
            downloadManager.isDownloaded(currentTrack.id) ||
              currentTrack.fileId.startsWith("file://"),
          );
        }
      });

      return () => {
        active = false;
      };
    }, [currentTrack]),
  );

  const handleClose = useCallback(() => {
    router.navigate(returnHref);
  }, [returnHref, router]);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return;

      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          handleClose();
          return true;
        },
      );

      return () => subscription.remove();
    }, [handleClose]),
  );

  if (!currentTrack) {
    return <Redirect href={"/(tabs)/listen" as Href} />;
  }

  const resolvedDuration =
    progress.duration > 0 ? progress.duration : currentTrack.duration;
  const safeDuration = Number.isFinite(resolvedDuration)
    ? resolvedDuration
    : currentTrack.duration;
  const safePosition = Number.isFinite(progress.position)
    ? Math.min(Math.max(progress.position, 0), safeDuration)
    : 0;
  const progressPercent =
    safeDuration > 0 ? Math.min((safePosition / safeDuration) * 100, 100) : 0;
  const BULB_SIZE = 16;
  const bulbLeft =
    seekBarWidth > 0
      ? Math.min(
          Math.max((seekBarWidth * progressPercent) / 100 - BULB_SIZE / 2, 0),
          Math.max(seekBarWidth - BULB_SIZE, 0),
        )
      : 0;
  const remainingSeconds = Math.max(safeDuration - safePosition, 0);
  const isDownloading = downloadingId === currentTrack.id;

  const handleSeekPress = (event: GestureResponderEvent) => {
    if (safeDuration <= 0 || seekBarWidth <= 0) {
      return;
    }

    const tapX = Math.min(
      Math.max(event.nativeEvent.locationX, 0),
      seekBarWidth,
    );
    const nextPosition = (tapX / seekBarWidth) * safeDuration;
    void TrackPlayer.seekTo(nextPosition);
  };

  const handleSeekBy = (seconds: number) => {
    const nextPosition = Math.min(
      Math.max(safePosition + seconds, 0),
      safeDuration,
    );
    void TrackPlayer.seekTo(nextPosition);
  };

  const handleDownload = async () => {
    if (isDownloading || isDownloaded || downloadingId) return;

    try {
      setDownloadingId(currentTrack.id);
      const audioUrl = getAudioViewUrl(currentTrack.fileId, currentMode);
      const result = await downloadManager.downloadAudio(
        currentTrack.id,
        currentTrack.title,
        currentTrack.duration,
        audioUrl,
        currentMode,
        currentTrack.thumbnail || getThumbnailUrl(currentTrack.youtubeId),
      );

      if (result) {
        setIsDownloaded(true);
        if (Platform.OS === "android") {
          ToastAndroid.show(
            "Audio downloaded successfully!",
            ToastAndroid.SHORT,
          );
        }
      } else {
        if (Platform.OS === "android") {
          ToastAndroid.show(
            "Sorry, download failed. Please try again.",
            ToastAndroid.SHORT,
          );
        } else {
          Alert.alert(
            "Download failed",
            "Sorry, we could not download this audio. Please try again.",
          );
        }
      }
    } catch (error) {
      console.error("[PlayerScreen] Download error:", error);
      if (Platform.OS === "android") {
        ToastAndroid.show(
          "Sorry, download failed. Please try again.",
          ToastAndroid.SHORT,
        );
      } else {
        Alert.alert(
          "Download failed",
          "Sorry, we could not download this audio. Please try again.",
        );
      }
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <View className="flex-1 bg-[#fcfaf5]">
      <Image
        source={require("@/assets/images/quran-bg-v3.png")}
        style={StyleSheet.absoluteFillObject}
        contentFit="cover"
      />
      <StatusBar barStyle="dark-content" />

      <View
        className="flex-1"
        style={{
          paddingTop: isOffline
            ? insets.top + OFFLINE_BANNER_HEIGHT + OFFLINE_BANNER_GAP
            : insets.top,
          paddingBottom: 56 + insets.bottom + 16,
        }}
      >
        <View className="flex-row items-center justify-between px-6 pt-2.5 gap-2">
          <View className="flex-row items-center gap-2">
            {Platform.OS === "ios" && (
              <TouchableOpacity
                onPress={handleClose}
                className="h-10 w-10 items-center justify-center rounded-full bg-white border border-black/10"
                accessibilityRole="button"
                accessibilityLabel="Close full player"
              >
                <MaterialIcons
                  name="keyboard-arrow-down"
                  size={26}
                  color="#17130b"
                />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={() => setIsAutoplay(!isAutoplay)}
              className={`h-10 px-4 items-center justify-center rounded-full border ${
                isAutoplay
                  ? "border-gold-600 bg-white"
                  : "border-black/10 bg-white"
              }`}
              accessibilityRole="button"
              accessibilityLabel={
                isAutoplay ? "Disable autoplay" : "Enable autoplay"
              }
            >
              <Text
                className={`text-sm font-semibold ${
                  isAutoplay ? "text-gold-700" : "text-[#17130b]"
                }`}
              >
                Autoplay
              </Text>
            </TouchableOpacity>
          </View>

          {Platform.OS !== "web" && (
            <TouchableOpacity
              onPress={() => void handleDownload()}
              disabled={isDownloading || isDownloaded}
              className="h-10 px-4 flex-row items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white"
              accessibilityRole="button"
              accessibilityLabel={
                isDownloaded
                  ? "Audio downloaded"
                  : isDownloading
                    ? "Downloading audio"
                    : "Download audio"
              }
            >
              {isDownloading ? (
                <ActivityIndicator size="small" color="#b45309" />
              ) : (
                <MaterialIcons
                  name={isDownloaded ? "check-circle" : "download"}
                  size={18}
                  color="#b45309"
                />
              )}
              <Text className="text-sm font-semibold text-[#17130b]">
                {isDownloading
                  ? "Downloading"
                  : isDownloaded
                    ? "Downloaded"
                    : "Download"}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <View className="flex-1 px-6 pb-6">
          <View className="items-center justify-end flex-1">
            <Text
              className="mb-8 w-full text-center text-2xl font-bold text-[#17130b]"
              numberOfLines={2}
              ellipsizeMode="tail"
            >
              {currentTrack.title}
            </Text>

            <View className="w-full mt-8">
              <Pressable
                onLayout={(event) => {
                  setSeekBarWidth(event.nativeEvent.layout.width);
                }}
                onPress={handleSeekPress}
                className="justify-center h-5"
                accessibilityRole="adjustable"
                accessibilityLabel="Seek audio position"
                accessibilityHint="Tap the progress bar to jump to a specific time"
              >
                <View
                  className="overflow-hidden rounded-full bg-white/80"
                  style={{ height: 5 }}
                >
                  <View
                    className="rounded-full bg-amber-700"
                    style={{ width: `${progressPercent}%`, height: 5 }}
                  />
                </View>
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    left: bulbLeft,
                    top: 2,
                    width: BULB_SIZE,
                    height: BULB_SIZE,
                    borderRadius: BULB_SIZE / 2,
                    backgroundColor: "#b45309",
                    borderWidth: 2,
                    borderColor: "#ffffff",
                    alignItems: "center",
                    justifyContent: "center",
                    shadowColor: "#000",
                    shadowOffset: { width: 0, height: 1 },
                    shadowOpacity: 0.25,
                    shadowRadius: 2,
                    elevation: 3,
                  }}
                >
                  <View
                    style={{
                      width: 4,
                      height: 4,
                      borderRadius: 2,
                      backgroundColor: "#fde68a",
                    }}
                  />
                </View>
              </Pressable>

              <View className="flex-row items-center justify-between mt-2">
                <Text className="text-xs font-medium text-[#17130b]">
                  {formatDuration(Math.floor(safePosition))}
                </Text>
                <Text className="text-xs font-medium text-[#17130b]">
                  -{formatDuration(Math.floor(remainingSeconds))}
                </Text>
              </View>
            </View>
          </View>

          <View className="items-center mt-8">
            <View className="flex-row items-center justify-center gap-5">
              <TouchableOpacity
                onPress={() => handleSeekBy(-10)}
                className="items-center justify-center w-14 h-14"
                accessibilityRole="button"
                accessibilityLabel="Seek back 10 seconds"
              >
                <MaterialIcons name="replay-10" size={30} color="#17130b" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  void (isBrowsePlaying ? pauseBrowse() : play());
                }}
                className="items-center justify-center w-20 h-20 rounded-full bg-white border border-black/10 shadow-lg"
                accessibilityRole="button"
                accessibilityLabel={
                  isBrowsePlaying ? "Pause track" : "Play track"
                }
              >
                {isBrowseBuffering ? (
                  <ActivityIndicator size="small" color={colors.primary.dark} />
                ) : (
                  <MaterialIcons
                    name={isBrowsePlaying ? "pause" : "play-arrow"}
                    size={48}
                    color={colors.primary.dark}
                  />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handleSeekBy(30)}
                className="items-center justify-center w-14 h-14"
                accessibilityRole="button"
                accessibilityLabel="Seek forward 30 seconds"
              >
                <MaterialIcons name="forward-30" size={30} color="#17130b" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}
