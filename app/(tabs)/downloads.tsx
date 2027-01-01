import { MiniPlayer } from "@/components/MiniPlayer";
import { colors } from "@/constants/theme";
import { useHeaderVisibility } from "@/contexts/HeaderVisibilityContext";
import { useOffline } from "@/contexts/OfflineContext";
import { useTabBarVisibility } from "@/contexts/TabBarVisibilityContext";
import { useTrackPlayer } from "@/contexts/TrackPlayerContext";
import { formatDuration, type AudioMode } from "@/services/appwrite";
import {
  downloadManager,
  type DownloadedAudio,
} from "@/services/downloadManager";
import { playbackQueueOrigin } from "@/services/playbackOrigin";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StatusBar,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type ModeFilter = "all" | AudioMode;

const MODE_FILTERS: { key: ModeFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "tilawat", label: "Tilawat" },
  { key: "translation", label: "Translation" },
  { key: "tafseer", label: "Tafseer" },
];

function getModeLabel(mode: ModeFilter): string {
  return MODE_FILTERS.find((item) => item.key === mode)?.label ?? "All";
}

function shuffleArray<T>(items: T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function SwipeableDownloadCard({
  item,
  onPress,
  onDelete,
  isCurrentlyPlaying,
  progressPercent,
}: {
  item: DownloadedAudio;
  onPress: () => void;
  onDelete: () => void;
  isCurrentlyPlaying: boolean;
  progressPercent: number;
}) {
  const translateX = useSharedValue(0);
  const itemHeight = useSharedValue(1);
  const opacity = useSharedValue(1);

  const handleDelete = useCallback(() => {
    translateX.value = withTiming(-500, { duration: 300 });
    opacity.value = withTiming(0, { duration: 300 });
    itemHeight.value = withTiming(0, { duration: 300 }, (finished) => {
      "worklet";
      if (finished) {
        runOnJS(onDelete)();
      }
    });
  }, [onDelete, translateX, opacity, itemHeight]);

  const panGesture = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .onUpdate((event) => {
      if (event.translationX < 0) {
        translateX.value = Math.max(event.translationX, -80);
      }
    })
    .onEnd((event) => {
      const shouldRevealDelete = event.translationX < -40;
      translateX.value = withSpring(shouldRevealDelete ? -80 : 0);
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
    height: itemHeight.value === 0 ? 0 : undefined,
    opacity: opacity.value,
  }));

  const deleteButtonStyle = useAnimatedStyle(() => ({
    opacity: translateX.value < -20 ? 1 : 0,
  }));

  const thumbnailSource = item.thumbnail
    ? { uri: item.thumbnail }
    : require("@/assets/images/icon.png");

  return (
    <View className="relative mb-2">
      <Animated.View
        style={deleteButtonStyle}
        className="absolute top-0 bottom-0 z-10 justify-center right-6"
      >
        <Pressable
          onPress={handleDelete}
          className="p-2"
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityLabel={`Delete ${item.title}`}
        >
          <MaterialIcons name="delete" size={24} color="#ef4444" />
        </Pressable>
      </Animated.View>

      <GestureDetector gesture={panGesture}>
        <Animated.View style={animatedStyle} className="bg-[#fcfaf5]">
          <View className="flex-row items-start gap-4">
            <TouchableOpacity
              onPress={onPress}
              activeOpacity={0.7}
              accessibilityLabel={`Play ${item.title}`}
              accessibilityRole="button"
            >
              <View>
                <Image
                  source={thumbnailSource}
                  style={{ width: 160, height: 90, borderRadius: 8 }}
                  contentFit="cover"
                  transition={200}
                />
                {isCurrentlyPlaying && (
                  <View
                    className="absolute inset-0 items-center justify-center"
                    style={{
                      borderRadius: 8,
                      backgroundColor: "rgba(0,0,0,0.4)",
                    }}
                  >
                    <MaterialIcons
                      name="equalizer"
                      size={28}
                      color={colors.primary.light}
                    />
                  </View>
                )}
                {progressPercent > 0 && (
                  <View
                    className="absolute bottom-0 left-0 right-0 overflow-hidden"
                    style={{
                      height: 3,
                      borderBottomLeftRadius: 8,
                      borderBottomRightRadius: 8,
                    }}
                  >
                    <View className="absolute inset-0 bg-black/10" />
                    <View
                      className="h-full bg-amber-700"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </View>
                )}
                <View className="absolute bottom-1 right-1 bg-black/80 px-1.5 py-0.5 rounded">
                  <Text className="text-xs font-semibold text-white">
                    {formatDuration(item.duration)}
                  </Text>
                </View>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={onPress}
              activeOpacity={0.7}
              className="flex-1 gap-1.5 pr-2"
              accessibilityLabel={`Play ${item.title}`}
              accessibilityRole="button"
            >
              <Text
                className={`text-base font-medium ${
                  isCurrentlyPlaying ? "text-gold-600" : "text-[#17130b]"
                }`}
                numberOfLines={2}
              >
                {item.title}
              </Text>
              <View className="flex-row items-center gap-1.5">
                <MaterialIcons
                  name="check-circle"
                  size={14}
                  color={colors.primary.dark}
                />
                <Text className="text-xs font-medium text-gold-600">Saved</Text>
                <Text className="text-xs text-[#8b8375]">
                  · {getModeLabel(item.mode)}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

export default function DownloadsScreen() {
  const {
    playTrack,
    currentTrack,
    isBrowsePlaying,
    play,
    pauseBrowse,
    isBrowseEnded,
    isAutoplay,
  } = useTrackPlayer();
  const insets = useSafeAreaInsets();
  const {
    handleScroll: handleHeaderScroll,
    translateY: headerTranslateY,
    showHeader,
  } = useHeaderVisibility();
  const { handleScroll: handleTabBarScroll, showTabBar } =
    useTabBarVisibility();
  const [mode, setMode] = useState<ModeFilter>("all");
  const { offlineHeaderExtra } = useOffline();
  const [downloads, setDownloads] = useState<DownloadedAudio[]>([]);
  const [isShuffled, setIsShuffled] = useState(false);
  const [shuffledOrder, setShuffledOrder] = useState<string[] | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchInputRef = useRef<TextInput>(null);
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [loading, setLoading] = useState(true);
  const [audioProgress, setAudioProgress] = useState<Record<string, number>>(
    {},
  );

  const loadDownloads = useCallback(async () => {
    await downloadManager.initialize();
    setDownloads(downloadManager.getAllDownloads());
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      showHeader();
      showTabBar();
      void loadDownloads();
    }, [showHeader, showTabBar, loadDownloads]),
  );

  const filteredDownloads = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const matching = downloads.filter(
      (d) =>
        (mode === "all" || d.mode === mode) &&
        (query.length === 0 || d.title.toLowerCase().includes(query)),
    );

    if (!isShuffled || !shuffledOrder) return matching;

    const orderMap = new Map(shuffledOrder.map((id, idx) => [id, idx]));
    return [...matching].sort((a, b) => {
      const ai = orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const bi = orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return ai - bi;
    });
  }, [downloads, mode, searchQuery, isShuffled, shuffledOrder]);

  // Keep a stable ref of values needed in autoplay effect to avoid stale closures
  const autoplayRef = useRef({
    isAutoplay,
    filteredDownloads,
    currentTrack,
    playTrack,
  });

  useEffect(() => {
    autoplayRef.current = {
      isAutoplay,
      filteredDownloads,
      currentTrack,
      playTrack,
    };
  });

  // Autoplay: when a downloaded track finishes, play the next track in this list
  useEffect(() => {
    if (!isBrowseEnded) return;
    const {
      isAutoplay: autoplayEnabled,
      filteredDownloads: list,
      currentTrack: activeTrack,
      playTrack: playNextTrack,
    } = autoplayRef.current;
    if (!autoplayEnabled || !activeTrack) return;
    if (playbackQueueOrigin.current !== "downloads") return;

    const currentIndex = list.findIndex((d) => d.id === activeTrack.id);
    if (currentIndex === -1 || currentIndex >= list.length - 1) return;

    const next = list[currentIndex + 1];
    void playNextTrack(
      {
        id: next.id,
        title: next.title,
        duration: next.duration,
        fileId: next.localUri,
        thumbnail: next.thumbnail || null,
        youtubeId: "",
        uploader: null,
      },
      next.mode,
    );
  }, [isBrowseEnded]);

  useEffect(() => {
    if (filteredDownloads.length === 0) {
      setAudioProgress({});
      return;
    }

    const keys = filteredDownloads.map((item) => `@audio_progress_${item.id}`);
    AsyncStorage.multiGet(keys).then((pairs) => {
      const map: Record<string, number> = {};
      pairs.forEach(([key, value]) => {
        if (!value) return;
        try {
          const { position, duration } = JSON.parse(value) as {
            position?: number;
            duration?: number;
          };
          if (duration && duration > 0 && position && position > 0) {
            map[key.replace("@audio_progress_", "")] = Math.min(
              (position / duration) * 100,
              100,
            );
          }
        } catch {
          // ignore malformed progress entries
        }
      });
      setAudioProgress(map);
    });
  }, [filteredDownloads]);

  const switchMode = (newMode: ModeFilter) => {
    if (newMode === mode) return;
    setMode(newMode);
    Keyboard.dismiss();
    setSearchQuery("");
    setShowModeMenu(false);
  };

  // Android hardware back exits search mode before leaving the screen.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return;

      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          if (searchQuery.length > 0 || isSearchFocused) {
            setSearchQuery("");
            searchInputRef.current?.blur();
            Keyboard.dismiss();
            setIsSearchFocused(false);
            return true;
          }
          return false;
        },
      );

      return () => subscription.remove();
    }, [searchQuery, isSearchFocused]),
  );

  const handleShuffle = () => {
    if (isShuffled) {
      setIsShuffled(false);
      setShuffledOrder(null);
      return;
    }

    setShuffledOrder(shuffleArray(downloads.map((d) => d.id)));
    setIsShuffled(true);
  };

  const handlePlay = (item: DownloadedAudio) => {
    playbackQueueOrigin.current = "downloads";
    if (currentTrack?.id === item.id && isBrowsePlaying) {
      void pauseBrowse();
    } else if (currentTrack?.id === item.id && !isBrowsePlaying) {
      void play();
    } else {
      void playTrack(
        {
          id: item.id,
          title: item.title,
          duration: item.duration,
          fileId: item.localUri,
          thumbnail: item.thumbnail || null,
          youtubeId: "",
          uploader: null,
        },
        item.mode,
      );
    }
  };

  const handleDelete = useCallback(async (item: DownloadedAudio) => {
    const success = await downloadManager.deleteDownload(item.id);
    if (success) {
      setDownloads(downloadManager.getAllDownloads());
    }
  }, []);

  const clearSelectedModeDownloads = async () => {
    const removedIds = new Set(
      downloads
        .filter((item) => mode === "all" || item.mode === mode)
        .map((item) => item.id),
    );

    const success = await downloadManager.clearDownloadsByMode(mode);
    if (!success) {
      Alert.alert(
        "Could not delete downloads",
        "Sorry, we could not delete the downloads right now. Please try again.",
      );
      return;
    }

    if (currentTrack && removedIds.has(currentTrack.id) && isBrowsePlaying) {
      await pauseBrowse();
    }

    setDownloads(downloadManager.getAllDownloads());
  };

  const handleDeleteAll = () => {
    const modeDownloads = downloads.filter(
      (item) => mode === "all" || item.mode === mode,
    );
    if (modeDownloads.length === 0) return;

    const count = modeDownloads.length;
    const message =
      mode === "all"
        ? `Delete all ${count} downloaded audio${count === 1 ? "" : "s"} from your device? This cannot be undone.`
        : `Delete all ${count} ${getModeLabel(mode)} downloaded audio${count === 1 ? "" : "s"} from your device? Downloads in other modes will stay.`;

    Alert.alert("Delete All Downloads", message, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete All",
        style: "destructive",
        onPress: () => {
          void clearSelectedModeDownloads();
        },
      },
    ]);
  };

  const handleScroll = (event: any) => {
    handleHeaderScroll(event);
    handleTabBarScroll(event);
  };

  const headerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: headerTranslateY.value }],
  }));

  const miniPlayerPadding = currentTrack ? 216 : 152;

  const renderItem = ({ item }: { item: DownloadedAudio }) => {
    const isCurrentlyPlaying = currentTrack?.id === item.id && isBrowsePlaying;
    const progressPercent = audioProgress[item.id] ?? 0;

    return (
      <View className="px-4 pt-2">
        <SwipeableDownloadCard
          item={item}
          onPress={() => handlePlay(item)}
          onDelete={() => {
            void handleDelete(item);
          }}
          isCurrentlyPlaying={isCurrentlyPlaying}
          progressPercent={progressPercent}
        />
      </View>
    );
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <View className="flex-1 bg-[#fcfaf5]">
        <StatusBar barStyle="dark-content" />

        <Modal
          visible={showModeMenu}
          transparent
          animationType="fade"
          onRequestClose={() => setShowModeMenu(false)}
        >
          <TouchableWithoutFeedback onPress={() => setShowModeMenu(false)}>
            <View className="flex-1 bg-black/10">
              <TouchableWithoutFeedback>
                <View
                  className="absolute right-4 bg-white rounded-xl overflow-hidden shadow-lg border border-black/10"
                  style={{ top: 156 + offlineHeaderExtra }}
                >
                  {MODE_FILTERS.map((m, index) => (
                    <TouchableOpacity
                      key={m.key}
                      onPress={() => switchMode(m.key)}
                      className={`px-4 py-3 flex-row items-center justify-between ${
                        index < MODE_FILTERS.length - 1
                          ? "border-b border-black/10"
                          : ""
                      } ${mode === m.key ? "bg-primary/20" : ""}`}
                      style={{ minWidth: 140 }}
                    >
                      <Text
                        className={`font-medium ${
                          mode === m.key ? "text-gold-600" : "text-[#17130b]"
                        }`}
                      >
                        {m.label}
                      </Text>
                      {mode === m.key && (
                        <MaterialIcons
                          name="check"
                          size={18}
                          color={colors.primary.dark}
                        />
                      )}
                    </TouchableOpacity>
                  ))}
                </View>
              </TouchableWithoutFeedback>
            </View>
          </TouchableWithoutFeedback>
        </Modal>

        <Animated.View
          style={[headerAnimatedStyle]}
          className="absolute top-0 left-0 right-0 z-50 bg-[#fcfaf5]"
        >
          <View
            className="px-4 pb-3"
            style={{ paddingTop: 56 + offlineHeaderExtra }}
          >
            <View className="flex-row items-center gap-3">
              <View className="flex-1 flex-row items-center bg-white border border-black/10 rounded-xl px-3 gap-2">
                <MaterialIcons name="search" size={20} color="#8b8375" />
                <TextInput
                  ref={searchInputRef}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  onFocus={() => setIsSearchFocused(true)}
                  onBlur={() => setIsSearchFocused(false)}
                  placeholder="Search downloads..."
                  placeholderTextColor="#8b8375"
                  className="flex-1 py-3 text-sm text-[#17130b]"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                  accessibilityLabel="Search downloads"
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setSearchQuery("")}
                    accessibilityLabel="Clear search"
                  >
                    <MaterialIcons name="close" size={18} color="#8b8375" />
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity
                onPress={() => {
                  Keyboard.dismiss();
                  setShowModeMenu(!showModeMenu);
                }}
                className="bg-amber-700 px-4 py-2.5 rounded-xl flex-row items-center gap-2"
                accessibilityLabel="Select mode"
              >
                <Text className="text-sm font-semibold text-white">
                  {getModeLabel(mode)}
                </Text>
                <MaterialIcons
                  name={
                    showModeMenu ? "keyboard-arrow-up" : "keyboard-arrow-down"
                  }
                  size={20}
                  color="#ffffff"
                />
              </TouchableOpacity>
            </View>

            <View className="px-1 mt-3 flex-row items-center justify-between">
              <Text className="text-lg font-semibold text-[#17130b]">
                Your Downloads
              </Text>
              {filteredDownloads.length > 0 && (
                <TouchableOpacity
                  onPress={handleDeleteAll}
                  className="px-3 py-1.5 rounded-xl flex-row items-center gap-1 bg-white border border-amber-700/30"
                  accessibilityRole="button"
                  accessibilityLabel={`Delete all ${getModeLabel(mode)} downloads`}
                >
                  <MaterialIcons
                    name="delete-outline"
                    size={18}
                    color="#b45309"
                  />
                  <Text className="text-xs font-semibold text-[#17130b]">
                    Delete All
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </Animated.View>

        {loading ? (
          <View
            className="items-center justify-center flex-1"
            style={{ paddingTop: 120 + offlineHeaderExtra }}
          >
            <ActivityIndicator size="large" color={colors.primary.dark} />
            <Text className="mt-3 text-[#8b8375]">Loading downloads...</Text>
          </View>
        ) : (
          <Animated.FlatList
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            onTouchEnd={() => Keyboard.dismiss()}
            data={filteredDownloads}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            ListEmptyComponent={
              <View className="items-center justify-center py-16">
                <MaterialIcons name="download-done" size={64} color="#8b8375" />
                <Text className="mt-4 text-lg font-medium text-[#665f52]">
                  No downloads yet
                </Text>
                <Text className="px-8 mt-2 text-center text-[#8b8375]">
                  Download audios from the Browse tab to listen offline
                </Text>
              </View>
            }
            contentContainerStyle={{
              paddingTop: 160 + offlineHeaderExtra,
              paddingBottom: miniPlayerPadding,
            }}
            showsVerticalScrollIndicator={false}
          />
        )}

        <MiniPlayer />

        {/* Shuffle FAB */}
        {!loading && filteredDownloads.length > 0 && (
          <View
            style={{
              position: "absolute",
              right: 20,
              bottom: (currentTrack ? 138 : 72) + insets.bottom,
              zIndex: 60,
              elevation: 20,
            }}
            pointerEvents="box-none"
          >
            <TouchableOpacity
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                handleShuffle();
              }}
              activeOpacity={0.88}
              accessibilityRole="button"
              accessibilityLabel={
                isShuffled ? "Turn shuffle off" : "Shuffle downloads"
              }
              accessibilityState={{ selected: isShuffled }}
              className="rounded-full bg-amber-700 border border-amber-500/40"
              style={{
                shadowColor: "#92400e",
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.32,
                shadowRadius: 12,
                elevation: 10,
              }}
            >
              <LinearGradient
                colors={
                  isShuffled ? ["#92400e", "#78350f"] : ["#d97706", "#b45309"]
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ borderRadius: 999 }}
              >
                <View className="h-14 flex-row items-center gap-2 px-5">
                  <Ionicons name="shuffle" size={21} color="#ffffff" />
                  <Text className="text-sm font-semibold tracking-wide text-white">
                    {isShuffled ? "Shuffle On" : "Shuffle"}
                  </Text>
                  {isShuffled && (
                    <View className="ml-0.5 h-4 w-4 items-center justify-center rounded-full bg-white/25">
                      <Ionicons name="checkmark" size={11} color="#ffffff" />
                    </View>
                  )}
                </View>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </GestureHandlerRootView>
  );
}
