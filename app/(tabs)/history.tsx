import { MiniPlayer } from "@/components/MiniPlayer";
import { colors } from "@/constants/theme";
import { useHeaderVisibility } from "@/contexts/HeaderVisibilityContext";
import { useOffline } from "@/contexts/OfflineContext";
import { useTabBarVisibility } from "@/contexts/TabBarVisibilityContext";
import { useTrackPlayer } from "@/contexts/TrackPlayerContext";
import {
  formatDuration,
  getAudioViewUrl,
  getThumbnailUrl,
  type AudioMode,
} from "@/services/appwrite";
import { downloadManager } from "@/services/downloadManager";
import { historyManager, type HistoryEntry } from "@/services/historyManager";
import {
  playbackQueueOrigin,
  playbackTrackModes,
} from "@/services/playbackOrigin";
import { MaterialIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import TrackPlayer from "@weights-ai/react-native-track-player";
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  StatusBar,
  Text,
  ToastAndroid,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

type HistoryModeFilter = AudioMode | "all";

const MODES: { key: HistoryModeFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "tilawat", label: "Tilawat" },
  { key: "translation", label: "Translation" },
  { key: "tafseer", label: "Tafseer" },
];
const MODE_KEY = "@mode_history";
const PROGRESS_PREFIX = "@audio_progress_";

function isHistoryModeFilter(value: string | null): value is HistoryModeFilter {
  return MODES.some((item) => item.key === value);
}

function formatPlayedAt(timestamp: number) {
  const date = new Date(timestamp);
  const diffMs = Date.now() - timestamp;
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

  if (diffHours < 1) return "Played recently";
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString();
}

export default function HistoryScreen() {
  const { playTrack, currentTrack, isBrowsePlaying, play, pauseBrowse } =
    useTrackPlayer();
  const {
    handleScroll: handleHeaderScroll,
    translateY: headerTranslateY,
    showHeader,
  } = useHeaderVisibility();
  const { handleScroll: handleTabBarScroll, showTabBar } =
    useTabBarVisibility();
  const [mode, setMode] = useState<HistoryModeFilter | null>(null);
  const { offlineHeaderExtra } = useOffline();
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [loading, setLoading] = useState(true);
  const [audioProgress, setAudioProgress] = useState<Record<string, number>>(
    {},
  );
  const [downloads, setDownloads] = useState<Set<string>>(new Set());
  const [downloading, setDownloading] = useState<Set<string>>(new Set());

  const loadHistory = useCallback(async () => {
    await historyManager.initialize();
    setHistory(historyManager.getAllHistory());
    await downloadManager.initialize();
    setDownloads(new Set(downloadManager.getAllDownloads().map((d) => d.id)));
    setLoading(false);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(MODE_KEY).then((saved) => {
      setMode(isHistoryModeFilter(saved) ? saved : "tilawat");
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      showHeader();
      showTabBar();
      void loadHistory();
    }, [showHeader, showTabBar, loadHistory]),
  );

  const filteredHistory = useMemo(() => {
    const selectedMode = mode ?? "tilawat";
    if (selectedMode === "all") return history;
    return history.filter((item) => item.mode === selectedMode);
  }, [history, mode]);

  const refreshAudioProgress = useCallback(() => {
    if (filteredHistory.length === 0) {
      setAudioProgress({});
      return;
    }

    const keys = filteredHistory.map((item) => `${PROGRESS_PREFIX}${item.id}`);
    AsyncStorage.multiGet(keys)
      .then((pairs) => {
        const map: Record<string, number> = {};
        pairs.forEach(([key, value]) => {
          if (!value) return;
          try {
            const parsed = JSON.parse(value) as {
              position?: number;
              duration?: number;
              completed?: boolean;
            };
            const position =
              typeof parsed.position === "number" ? parsed.position : 0;
            const duration =
              typeof parsed.duration === "number" ? parsed.duration : 0;
            if (duration > 0 && (position > 0 || parsed.completed)) {
              map[key.replace(PROGRESS_PREFIX, "")] = parsed.completed
                ? 100
                : Math.min((position / duration) * 100, 100);
            }
          } catch {
            // ignore malformed progress entries
          }
        });
        setAudioProgress(map);
      })
      .catch(() => {});
  }, [filteredHistory]);

  useEffect(() => {
    refreshAudioProgress();
  }, [refreshAudioProgress]);

  // Keep card progress bars in sync with pause/resume/track changes.
  useEffect(() => {
    const timer = setTimeout(refreshAudioProgress, 500);
    return () => clearTimeout(timer);
  }, [isBrowsePlaying, currentTrack?.id, refreshAudioProgress]);

  const switchMode = (newMode: HistoryModeFilter) => {
    if (newMode === mode) return;
    setMode(newMode);
    void AsyncStorage.setItem(MODE_KEY, newMode);
    setShowModeMenu(false);
  };

  const clearProgressForSelectedMode = async () => {
    const selectedMode = mode ?? "tilawat";
    const selectedLabel = getModeLabel(selectedMode);
    const keysToRemove = new Set<string>();
    const clearedTrackIds = new Set<string>();

    if (selectedMode === "all") {
      const allKeys = await AsyncStorage.getAllKeys();
      allKeys
        .filter((key) => key.startsWith(PROGRESS_PREFIX))
        .forEach((key) => {
          keysToRemove.add(key);
          clearedTrackIds.add(key.slice(PROGRESS_PREFIX.length));
        });
    } else {
      // Clear saved progress of history entries for the selected mode.
      history.forEach((item) => {
        if (item.mode === selectedMode) {
          keysToRemove.add(`${PROGRESS_PREFIX}${item.id}`);
          clearedTrackIds.add(item.id);
        }
      });

      // Also clear matching progress for tracks no longer in the history list.
      const allKeys = await AsyncStorage.getAllKeys();
      const otherProgressKeys = allKeys.filter(
        (key) => key.startsWith(PROGRESS_PREFIX) && !keysToRemove.has(key),
      );
      if (otherProgressKeys.length > 0) {
        const pairs = await AsyncStorage.multiGet(otherProgressKeys);
        pairs.forEach(([key, value]) => {
          if (!value) return;
          try {
            const parsed = JSON.parse(value) as { mode?: string };
            if (parsed.mode === selectedMode) {
              keysToRemove.add(key);
              clearedTrackIds.add(key.slice(PROGRESS_PREFIX.length));
            }
          } catch {
            // ignore malformed progress entries
          }
        });
      }
    }

    // If a cleared track is currently loaded and paused, reset it to 0 too.
    if (
      currentTrack &&
      clearedTrackIds.has(currentTrack.id) &&
      !isBrowsePlaying
    ) {
      await TrackPlayer.seekTo(0).catch(() => {});
    }

    if (keysToRemove.size > 0) {
      await AsyncStorage.multiRemove(Array.from(keysToRemove));
    }
    refreshAudioProgress();

    if (Platform.OS === "android") {
      ToastAndroid.show(
        `Cleared ${selectedLabel} progress`,
        ToastAndroid.SHORT,
      );
    }
  };

  const handleClearAllProgress = () => {
    const selectedMode = mode ?? "tilawat";
    const selectedLabel = getModeLabel(selectedMode);
    Alert.alert(
      "Clear All Progress",
      `Clear all playback progress for ${selectedLabel} audios? Next time you play them, they will start from the beginning. Your history list and downloads will stay.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear",
          style: "destructive",
          onPress: () => {
            void clearProgressForSelectedMode().catch((error) => {
              console.error("[History] Clear progress error:", error);
              Alert.alert(
                "Could not clear progress",
                "Sorry, we could not clear the progress right now. Please try again.",
              );
            });
          },
        },
      ],
    );
  };

  const handlePlay = (item: HistoryEntry) => {
    playbackQueueOrigin.current = "history";
    playbackTrackModes.current[item.id] = item.mode;
    if (currentTrack?.id === item.id && isBrowsePlaying) {
      void pauseBrowse();
      return;
    }

    if (currentTrack?.id === item.id && !isBrowsePlaying) {
      void play();
      return;
    }

    void playTrack(
      {
        id: item.id,
        title: item.title,
        duration: item.duration,
        fileId: item.fileId,
        thumbnail: item.thumbnail || null,
        youtubeId: item.youtubeId || "",
        uploader: null,
      },
      item.mode,
    );
  };

  const handleDownload = async (item: HistoryEntry) => {
    if (
      downloading.has(item.id) ||
      downloads.has(item.id) ||
      item.fileId.startsWith("file://")
    ) {
      return;
    }

    try {
      setDownloading((prev) => new Set(prev).add(item.id));
      const audioUrl = getAudioViewUrl(item.fileId, item.mode);
      const result = await downloadManager.downloadAudio(
        item.id,
        item.title,
        item.duration,
        audioUrl,
        item.mode,
        item.thumbnail ||
          (item.youtubeId ? getThumbnailUrl(item.youtubeId) : undefined),
      );

      if (result) {
        setDownloads((prev) => new Set(prev).add(item.id));
        if (Platform.OS === "android") {
          ToastAndroid.show(
            "Audio downloaded successfully!",
            ToastAndroid.SHORT,
          );
        }
      } else if (Platform.OS === "android") {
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
    } catch (error) {
      console.error("[History] Download error:", error);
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
      setDownloading((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handleScroll = (event: any) => {
    handleHeaderScroll(event);
    handleTabBarScroll(event);
  };

  const headerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: headerTranslateY.value }],
  }));

  const getModeLabel = (m: HistoryModeFilter) => {
    return MODES.find((item) => item.key === m)?.label || "Tilawat";
  };

  const miniPlayerPadding = currentTrack ? 170 : 100;

  if (mode === null) return null;

  return (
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
                style={{ top: 104 + offlineHeaderExtra }}
              >
                {MODES.map((item, index) => (
                  <TouchableOpacity
                    key={item.key}
                    onPress={() => switchMode(item.key)}
                    className={`px-4 py-3 flex-row items-center justify-between ${
                      index < MODES.length - 1 ? "border-b border-black/10" : ""
                    } ${mode === item.key ? "bg-primary/20" : ""}`}
                    style={{ minWidth: 140 }}
                  >
                    <Text
                      className={`font-medium ${
                        mode === item.key ? "text-gold-600" : "text-[#17130b]"
                      }`}
                    >
                      {item.label}
                    </Text>
                    {mode === item.key && (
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
          <View className="flex-row items-center justify-between gap-3">
            <Text className="text-2xl font-bold text-[#17130b]">History</Text>

            <View className="flex-row items-center gap-2">
              <TouchableOpacity
                onPress={handleClearAllProgress}
                className="px-3 py-2.5 rounded-xl flex-row items-center gap-1 bg-white border border-amber-700/30"
                accessibilityRole="button"
                accessibilityLabel={`Clear all ${getModeLabel(mode)} progress`}
              >
                <MaterialIcons
                  name="delete-outline"
                  size={18}
                  color="#b45309"
                />
                <Text className="text-xs font-semibold text-[#17130b]">
                  Clear All
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setShowModeMenu(!showModeMenu)}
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
          </View>
        </View>
      </Animated.View>

      {loading ? (
        <View
          className="items-center justify-center flex-1"
          style={{ paddingTop: 120 + offlineHeaderExtra }}
        >
          <ActivityIndicator size="large" color={colors.primary.dark} />
          <Text className="mt-3 text-[#8b8375]">Loading history...</Text>
        </View>
      ) : (
        <Animated.FlatList
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          data={filteredHistory}
          keyExtractor={(item) => `${item.mode}-${item.id}`}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <MaterialIcons name="history" size={64} color="#8b8375" />
              <Text className="mt-4 text-lg font-medium text-[#665f52]">
                No history yet
              </Text>
              <Text className="px-8 mt-2 text-center text-[#8b8375]">
                Audios you play from Browse or Downloads will appear here
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isCurrentlyPlaying =
              currentTrack?.id === item.id && isBrowsePlaying;
            const progressPercent = audioProgress[item.id] ?? 0;
            const isDownloaded =
              downloads.has(item.id) || item.fileId.startsWith("file://");
            const isDownloading = downloading.has(item.id);

            return (
              <View className="px-4 py-2">
                <TouchableOpacity
                  onPress={() => handlePlay(item)}
                  activeOpacity={0.7}
                  className="flex-row items-start gap-3"
                >
                  <View>
                    <Image
                      source={
                        item.thumbnail
                          ? { uri: item.thumbnail }
                          : require("@/assets/images/icon.png")
                      }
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
                    {progressPercent >= 100 && (
                      <View className="absolute top-1 left-1 rounded-full bg-white/95 p-0.5">
                        <MaterialIcons
                          name="check-circle"
                          size={18}
                          color="#b45309"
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

                  <View className="flex-1 gap-2">
                    <Text
                      className={`text-base font-medium ${
                        isCurrentlyPlaying ? "text-gold-600" : "text-[#17130b]"
                      }`}
                      numberOfLines={2}
                    >
                      {item.title}
                    </Text>
                    <Text className="text-xs text-[#8b8375]">
                      {mode === "all" ? `${getModeLabel(item.mode)} • ` : ""}
                      {formatPlayedAt(item.playedAt)}
                    </Text>
                  </View>

                  <View className="self-center">
                    {isDownloading ? (
                      <View className="items-center justify-center w-10 h-10">
                        <ActivityIndicator size="small" color="#b45309" />
                      </View>
                    ) : isDownloaded ? (
                      <View className="items-center justify-center w-10 h-10">
                        <MaterialIcons
                          name="check-circle"
                          size={24}
                          color="#b45309"
                        />
                      </View>
                    ) : (
                      <TouchableOpacity
                        onPress={() => void handleDownload(item)}
                        className="items-center justify-center w-10 h-10 rounded-full bg-amber-700/10 border border-amber-700/20"
                        accessibilityRole="button"
                        accessibilityLabel="Download audio"
                      >
                        <MaterialIcons
                          name="download"
                          size={22}
                          color="#b45309"
                        />
                      </TouchableOpacity>
                    )}
                  </View>
                </TouchableOpacity>
              </View>
            );
          }}
          contentContainerStyle={{
            paddingTop: 120 + offlineHeaderExtra,
            paddingBottom: miniPlayerPadding,
          }}
          showsVerticalScrollIndicator={false}
        />
      )}

      <MiniPlayer />
    </View>
  );
}
