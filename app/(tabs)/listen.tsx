import { MiniPlayer } from "@/components/MiniPlayer";
import { colors } from "@/constants/theme";
import { useHeaderVisibility } from "@/contexts/HeaderVisibilityContext";
import { useOffline } from "@/contexts/OfflineContext";
import { useTabBarVisibility } from "@/contexts/TabBarVisibilityContext";
import { useTrackPlayer } from "@/contexts/TrackPlayerContext";
import {
  fetchAudios,
  formatDuration,
  getAudioFallbackUrl,
  getAudioViewUrl,
  getThumbnailUrl,
  type AudioMode,
  type QuranAudio,
} from "@/services/appwrite";
import { downloadManager } from "@/services/downloadManager";
import { playbackQueueOrigin } from "@/services/playbackOrigin";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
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
  ToastAndroid,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const PAGE_SIZE = 25;
const BULK_PAGE_LIMIT = 100;
// ~128 kbps audio (~1 MB per minute); used only for the storage estimate.
const ESTIMATED_BYTES_PER_SECOND = 16_000;
const FALLBACK_DURATION_SECONDS = 15 * 60;
const MODES: { key: AudioMode; label: string }[] = [
  { key: "tilawat", label: "Tilawat" },
  { key: "translation", label: "Translation" },
  { key: "tafseer", label: "Tafseer" },
];
const MODE_KEY = "@mode_browse";

function formatEstimatedStorage(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${Math.max(1, Math.round(mb))} MB`;
}

async function fetchAllMatchingAudios(
  mode: AudioMode,
  search: string,
): Promise<QuranAudio[]> {
  const all: QuranAudio[] = [];
  let offset = 0;
  let expectedTotal = Infinity;

  while (all.length < expectedTotal) {
    const result = await fetchAudios(
      mode,
      BULK_PAGE_LIMIT,
      offset,
      search || undefined,
    );
    expectedTotal = result.total;
    if (result.documents.length === 0) break;
    all.push(...result.documents);
    offset += result.documents.length;
  }

  return all;
}

function shuffleArray<T>(items: T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

export default function AudiosScreen() {
  const {
    playTrack,
    currentTrack,
    isBrowsePlaying,
    play,
    pauseBrowse,
    isBrowseEnded,
    isAutoplay,
  } = useTrackPlayer();
  const {
    handleScroll: handleHeaderScroll,
    translateY: headerTranslateY,
    showHeader,
  } = useHeaderVisibility();
  const { handleScroll: handleTabBarScroll, showTabBar } =
    useTabBarVisibility();
  const insets = useSafeAreaInsets();
  const { offlineHeaderExtra } = useOffline();
  const [mode, setMode] = useState<AudioMode | null>(null);
  const [audios, setAudios] = useState<QuranAudio[]>([]);
  const [orderedAudios, setOrderedAudios] = useState<QuranAudio[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchInputRef = useRef<TextInput>(null);
  const [downloads, setDownloads] = useState<Set<string>>(new Set());
  const [downloading, setDownloading] = useState<Set<string>>(new Set());
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [isShuffled, setIsShuffled] = useState(false);
  const [audioProgress, setAudioProgress] = useState<Record<string, number>>(
    {},
  );
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [headerHeight, setHeaderHeight] = useState(116);
  const [preparingBulk, setPreparingBulk] = useState(false);
  const [bulkState, setBulkState] = useState<{
    total: number;
    completed: number;
    currentId: string | null;
    currentTitle: string;
    cancelling: boolean;
  } | null>(null);
  const bulkCancelRef = useRef(false);

  // Keep a stable ref of values needed in autoplay effect to avoid stale closures
  const autoplayRef = useRef({
    isAutoplay,
    audios,
    currentTrack,
    mode,
    playTrack,
  });
  useEffect(() => {
    autoplayRef.current = { isAutoplay, audios, currentTrack, mode, playTrack };
  });

  // Autoplay: when a browse track finishes, play the next track in the list
  useEffect(() => {
    if (!isBrowseEnded) return;
    const { isAutoplay, audios, currentTrack, mode, playTrack } =
      autoplayRef.current;
    if (!isAutoplay || !currentTrack) return;
    if (playbackQueueOrigin.current !== "browse") return;

    const currentIndex = audios.findIndex((a) => a.$id === currentTrack.id);
    if (currentIndex === -1 || currentIndex >= audios.length - 1) return;

    const next = audios[currentIndex + 1];
    playTrack(
      {
        id: next.$id,
        title: next.title,
        duration: next.duration,
        fileId: next.fileId,
        thumbnail: next.thumbnail,
        youtubeId: next.youtubeId,
        uploader: next.uploader,
      },
      mode!,
    );
  }, [isBrowseEnded]);

  // Initialize download manager and load persisted mode
  useEffect(() => {
    AsyncStorage.getItem(MODE_KEY).then((saved) => {
      setMode((saved as AudioMode) || "tilawat");
    });

    downloadManager.initialize().then(() => {
      const allDownloads = downloadManager.getAllDownloads();
      setDownloads(new Set(allDownloads.map((d) => d.id)));
    });
  }, []);

  const loadAudios = useCallback(
    async (
      offset = 0,
      search = activeSearch,
      currentMode = mode ?? "tilawat",
    ) => {
      try {
        if (offset === 0) setLoading(true);
        else setLoadingMore(true);

        const result = await fetchAudios(
          currentMode,
          PAGE_SIZE,
          offset,
          search,
        );
        setTotal(result.total);

        if (offset === 0) {
          setOrderedAudios(result.documents);
          setAudios(
            isShuffled ? shuffleArray(result.documents) : result.documents,
          );
        } else {
          setOrderedAudios((prev) => {
            const merged = [...prev, ...result.documents];
            setAudios(isShuffled ? shuffleArray(merged) : merged);
            return merged;
          });
        }
        setError(null);
      } catch (err) {
        setError("Failed to load audios. Please try again.");
        console.error("[Audios] Fetch error:", err);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [activeSearch, isShuffled, mode],
  );

  useEffect(() => {
    if (mode === null) return;
    loadAudios(0, activeSearch, mode);
  }, [activeSearch, mode, loadAudios]);

  const refreshAudioProgress = useCallback(() => {
    if (audios.length === 0) return;
    const keys = audios.map((a) => `@audio_progress_${a.$id}`);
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
            if (duration > 0) {
              map[key.replace("@audio_progress_", "")] = parsed.completed
                ? 100
                : Math.min((position / duration) * 100, 100);
            }
          } catch {
            // ignore malformed entries
          }
        });
        setAudioProgress(map);
      })
      .catch(() => {});
  }, [audios]);

  // Load persisted listen progress for all visible audios
  useEffect(() => {
    refreshAudioProgress();
  }, [refreshAudioProgress]);

  // Refresh card progress/done state when playback pauses, resumes, or ends.
  useEffect(() => {
    const timer = setTimeout(refreshAudioProgress, 500);
    return () => clearTimeout(timer);
  }, [isBrowsePlaying, isBrowseEnded, currentTrack?.id, refreshAudioProgress]);

  useFocusEffect(
    useCallback(() => {
      showHeader();
      showTabBar();
      refreshAudioProgress();
      downloadManager.initialize().then(() => {
        const allDownloads = downloadManager.getAllDownloads();
        setDownloads(new Set(allDownloads.map((d) => d.id)));
      });
    }, [showHeader, showTabBar, refreshAudioProgress]),
  );

  const switchMode = (newMode: AudioMode) => {
    if (newMode === mode) return;
    setMode(newMode);
    Keyboard.dismiss();
    AsyncStorage.setItem(MODE_KEY, newMode);
    setSearchQuery("");
    setActiveSearch("");
    setShowModeMenu(false);
  };

  const onSearchChange = (text: string) => {
    setSearchQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setActiveSearch(text);
    }, 400);
  };

  const clearSearch = () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    setSearchQuery("");
    setActiveSearch("");
  };

  // Android hardware back exits search mode before leaving the screen.
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return;

      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          if (
            searchQuery.length > 0 ||
            activeSearch.length > 0 ||
            isSearchFocused
          ) {
            clearSearch();
            searchInputRef.current?.blur();
            Keyboard.dismiss();
            setIsSearchFocused(false);
            return true;
          }
          return false;
        },
      );

      return () => subscription.remove();
    }, [searchQuery, activeSearch, isSearchFocused]),
  );

  const handleShuffle = () => {
    if (isShuffled) {
      setAudios(orderedAudios);
      setIsShuffled(false);
      return;
    }

    setAudios(shuffleArray(orderedAudios));
    setIsShuffled(true);
  };

  const loadMore = () => {
    if (!loadingMore && audios.length < total) {
      loadAudios(audios.length, activeSearch, mode!);
    }
  };

  const handlePlay = (item: QuranAudio) => {
    playbackQueueOrigin.current = "browse";
    // If this track is currently playing, toggle pause/play
    if (currentTrack?.id === item.$id && isBrowsePlaying) {
      pauseBrowse();
    } else if (currentTrack?.id === item.$id && !isBrowsePlaying) {
      play(); // This will resume the current track
    } else {
      // Play new track
      playTrack(
        {
          id: item.$id,
          title: item.title,
          duration: item.duration,
          fileId: item.fileId,
          thumbnail: item.thumbnail,
          youtubeId: item.youtubeId,
          uploader: item.uploader,
        },
        mode!,
      );
    }
  };

  const startBulkDownload = async (
    items: QuranAudio[],
    targetMode: AudioMode,
  ) => {
    if (bulkState) return;

    bulkCancelRef.current = false;
    setBulkState({
      total: items.length,
      completed: 0,
      currentId: null,
      currentTitle: "",
      cancelling: false,
    });

    let succeeded = 0;
    let failed = 0;
    let stoppedEarly = false;

    try {
      for (let i = 0; i < items.length; i += 1) {
        if (bulkCancelRef.current) {
          stoppedEarly = true;
          break;
        }

        const item = items[i];

        if (downloadManager.isDownloaded(item.$id)) {
          setDownloads((prev) => new Set(prev).add(item.$id));
          setBulkState((prev) =>
            prev ? { ...prev, completed: prev.completed + 1 } : prev,
          );
          continue;
        }

        setBulkState((prev) =>
          prev
            ? {
                ...prev,
                currentId: item.$id,
                currentTitle: item.title,
              }
            : prev,
        );

        const audioUrl = getAudioViewUrl(item.fileId, targetMode);
        let result = await downloadManager.downloadAudio(
          item.$id,
          item.title,
          item.duration,
          audioUrl,
          targetMode,
          item.thumbnail || getThumbnailUrl(item.youtubeId),
        );

        const fallbackUrl = item.fileId.startsWith("file://")
          ? null
          : getAudioFallbackUrl(item.youtubeId, targetMode);

        if (!result && fallbackUrl && fallbackUrl !== audioUrl) {
          result = await downloadManager.downloadAudio(
            item.$id,
            item.title,
            item.duration,
            fallbackUrl,
            targetMode,
            item.thumbnail || getThumbnailUrl(item.youtubeId),
          );
        }

        if (result) {
          succeeded += 1;
          setDownloads((prev) => new Set(prev).add(item.$id));
        } else {
          failed += 1;
        }

        setBulkState((prev) =>
          prev ? { ...prev, completed: prev.completed + 1 } : prev,
        );
      }

      downloadManager.initialize().then(() => {
        const allDownloads = downloadManager.getAllDownloads();
        setDownloads(new Set(allDownloads.map((d) => d.id)));
      });

      setBulkState(null);

      if (stoppedEarly) {
        Alert.alert(
          "Bulk Download Stopped",
          `Stopped after downloading ${succeeded} of ${items.length} audios. Downloaded audios are saved in Downloads.`,
        );
      } else if (failed === 0) {
        Alert.alert(
          "Download Complete",
          `All ${succeeded} audios have been downloaded and saved in Downloads.`,
        );
      } else {
        Alert.alert(
          "Bulk Download Finished",
          `Downloaded ${succeeded} of ${succeeded + failed} audios. Sorry, ${failed} ${
            failed === 1 ? "audio could" : "audios could"
          } not be downloaded. Please check your internet connection and try again.`,
        );
      }
    } finally {
      setBulkState(null);
      bulkCancelRef.current = false;
    }
  };

  const handleBulkDownloadPress = async () => {
    if (mode === null || bulkState || preparingBulk) return;

    const targetMode = mode;
    const search = activeSearch.trim();

    try {
      setPreparingBulk(true);
      await downloadManager.initialize();

      const allMatching = await fetchAllMatchingAudios(targetMode, search);
      const pendingItems = allMatching.filter(
        (item) => !downloadManager.isDownloaded(item.$id),
      );
      const skippedCount = allMatching.length - pendingItems.length;

      if (pendingItems.length === 0) {
        setDownloads(new Set(allMatching.map((item) => item.$id)));
        Alert.alert(
          "Already Downloaded",
          "All matching audios are already downloaded on this device.",
        );
        return;
      }

      const estimatedSeconds = pendingItems.reduce(
        (sum, item) =>
          sum + (item.duration > 0 ? item.duration : FALLBACK_DURATION_SECONDS),
        0,
      );
      const estimatedSizeLabel = formatEstimatedStorage(
        estimatedSeconds * ESTIMATED_BYTES_PER_SECOND,
      );
      const modeLabel = getModeLabel(targetMode);
      const scopeText = search
        ? ` matching your current search (${modeLabel})`
        : ` (${modeLabel})`;
      const messageParts = [
        `This will download ${pendingItems.length} ${
          pendingItems.length === 1 ? "audio" : "audios"
        }${scopeText}.`,
        `Estimated storage needed: ~${estimatedSizeLabel} (estimated from audio duration).`,
      ];
      if (skippedCount > 0) {
        messageParts.push(
          `${skippedCount} already downloaded ${
            skippedCount === 1 ? "audio" : "audios"
          } will be skipped.`,
        );
      }
      messageParts.push(
        "Please make sure you have enough free space on your device and a stable internet connection.",
      );

      Alert.alert("Bulk Download", messageParts.join("\n\n"), [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm",
          onPress: () => {
            void startBulkDownload(pendingItems, targetMode);
          },
        },
      ]);
    } catch (err) {
      console.error("[BulkDownload] Prepare error:", err);
      Alert.alert(
        "Bulk Download",
        "Sorry, we could not prepare the download list. Please check your internet connection and try again.",
      );
    } finally {
      setPreparingBulk(false);
    }
  };

  const handleCancelBulk = () => {
    bulkCancelRef.current = true;
    setBulkState((prev) => (prev ? { ...prev, cancelling: true } : prev));
  };

  const handleDownload = async (item: QuranAudio) => {
    if (bulkState) return;

    try {
      setDownloading((prev) => new Set(prev).add(item.$id));

      const audioUrl = getAudioViewUrl(item.fileId, mode!);

      const result = await downloadManager.downloadAudio(
        item.$id,
        item.title,
        item.duration,
        audioUrl,
        mode!,
        item.thumbnail || getThumbnailUrl(item.youtubeId),
      );

      setDownloading((prev) => {
        const newSet = new Set(prev);
        newSet.delete(item.$id);
        return newSet;
      });

      if (result) {
        setDownloads((prev) => new Set(prev).add(item.$id));

        // Show native toast
        if (Platform.OS === "android") {
          ToastAndroid.show(
            "Audio downloaded successfully!",
            ToastAndroid.SHORT,
          );
        }
      } else {
        if (Platform.OS === "android") {
          ToastAndroid.show("Failed to download audio", ToastAndroid.SHORT);
        }
      }
    } catch (error) {
      console.error("[Download] Error:", error);
      setDownloading((prev) => {
        const newSet = new Set(prev);
        newSet.delete(item.$id);
        return newSet;
      });

      if (Platform.OS === "android") {
        ToastAndroid.show("Failed to download audio", ToastAndroid.SHORT);
      }
    }
  };

  const handleDeleteDownload = (item: QuranAudio) => {
    Alert.alert(
      "Delete Download",
      "Are you sure you want to delete this downloaded audio?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const success = await downloadManager.deleteDownload(item.$id);
            if (success) {
              setDownloads((prev) => {
                const newSet = new Set(prev);
                newSet.delete(item.$id);
                return newSet;
              });
            }
          },
        },
      ],
    );
  };

  const handleScroll = (event: any) => {
    handleHeaderScroll(event);
    handleTabBarScroll(event);
  };

  const headerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: headerTranslateY.value }],
  }));

  const renderItem = ({ item }: { item: QuranAudio }) => {
    const thumbnailUri = item.thumbnail || getThumbnailUrl(item.youtubeId);
    const isCurrentlyPlaying = currentTrack?.id === item.$id && isBrowsePlaying;
    const isDownloaded = downloads.has(item.$id);
    const isDownloading =
      downloading.has(item.$id) || bulkState?.currentId === item.$id;
    const progressPercent = audioProgress[item.$id] ?? 0;

    return (
      <View className="px-4 py-2">
        <Pressable onPress={() => handlePlay(item)}>
          <View className="flex-row items-center gap-4">
            {/* Thumbnail */}
            <View>
              <Image
                source={{ uri: thumbnailUri }}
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
                <View className="absolute top-1 right-1 rounded-full bg-white/95 p-0.5">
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
              <View className="absolute bottom-1 right-1 rounded bg-white/90 px-1.5 py-0.5">
                <Text className="text-xs font-semibold text-[#17130b]">
                  {formatDuration(item.duration)}
                </Text>
              </View>
            </View>

            {/* Text Content */}
            <View className="flex-1 justify-start gap-1.5 pr-12">
              <Text
                className={`text-base font-medium ${isCurrentlyPlaying ? "text-primary-light" : "text-[#17130b]"}`}
                numberOfLines={2}
              >
                {item.title}
              </Text>
            </View>

            {/* Download Button - Always visible */}
            <View
              className="absolute right-0 top-1/2"
              style={{ transform: [{ translateY: -20 }] }}
            >
              {isDownloading ? (
                <View className="items-center justify-center w-10 h-10">
                  <MaterialIcons name="schedule" size={20} color="#b45309" />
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
                  onPress={() => handleDownload(item)}
                  disabled={bulkState !== null}
                  className={`items-center justify-center w-10 h-10 rounded-full bg-amber-700/10 border border-amber-700/20 ${
                    bulkState ? "opacity-40" : ""
                  }`}
                  accessibilityRole="button"
                  accessibilityLabel="Download audio"
                >
                  <MaterialIcons name="download" size={22} color="#b45309" />
                </TouchableOpacity>
              )}
            </View>
          </View>
        </Pressable>
      </View>
    );
  };

  const renderFooter = () => {
    if (!loadingMore) return null;
    return (
      <View className="items-center py-4">
        <ActivityIndicator color={colors.primary.light} />
      </View>
    );
  };

  // Rendered inside the FlatList so this row scrolls with the audio cards.
  const renderBulkDownloadHeader = () => (
    <View className="px-4 pb-1">
      <View className="h-10">
        {bulkState ? (
          <View className="h-10 overflow-hidden rounded-xl border border-amber-700/30 bg-white">
            <View
              className="absolute top-0 bottom-0 left-0 bg-amber-700/15"
              style={{
                width: `${
                  bulkState.total > 0
                    ? (bulkState.completed / bulkState.total) * 100
                    : 0
                }%`,
              }}
            />
            <View className="flex-1 flex-row items-center justify-between px-3.5">
              <Text
                className="flex-1 pr-2 text-xs font-semibold text-[#17130b]"
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {bulkState.cancelling
                  ? "Stopping bulk download..."
                  : `Downloading ${Math.min(
                      bulkState.completed + 1,
                      bulkState.total,
                    )} of ${bulkState.total}${
                      bulkState.currentTitle
                        ? ` • ${bulkState.currentTitle}`
                        : ""
                    }`}
              </Text>
              <TouchableOpacity
                onPress={handleCancelBulk}
                disabled={bulkState.cancelling}
                className={`rounded-full border border-amber-700/30 bg-white px-2.5 py-1 ${
                  bulkState.cancelling ? "opacity-40" : ""
                }`}
                accessibilityRole="button"
                accessibilityLabel="Cancel bulk download"
              >
                <Text className="text-xs font-semibold text-[#b45309]">
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View className="h-10 flex-row items-center justify-between">
            <TouchableOpacity
              onPress={() => void handleBulkDownloadPress()}
              disabled={
                preparingBulk || loading || error !== null || total === 0
              }
              className={`h-10 flex-row items-center gap-1.5 rounded-full border border-amber-700/30 bg-white px-3.5 ${
                preparingBulk || loading || error !== null || total === 0
                  ? "opacity-60"
                  : ""
              }`}
              accessibilityRole="button"
              accessibilityLabel={
                activeSearch.trim()
                  ? "Download all matching audios"
                  : "Download all audios in this mode"
              }
            >
              {preparingBulk ? (
                <ActivityIndicator size="small" color="#b45309" />
              ) : (
                <MaterialIcons name="download" size={18} color="#b45309" />
              )}
              <Text className="text-sm font-semibold text-[#17130b]">
                {preparingBulk
                  ? "Preparing..."
                  : activeSearch.trim()
                    ? "Download Results"
                    : "Download All"}
              </Text>
            </TouchableOpacity>

            <Text className="text-xs font-medium text-[#665f52]">
              {total} {total === 1 ? "audio" : "audios"}
            </Text>
          </View>
        )}
      </View>
    </View>
  );

  const getModeLabel = (m: AudioMode) => {
    return MODES.find((mode) => mode.key === m)?.label || "Tilawat";
  };

  const miniPlayerPadding = currentTrack ? 216 : 152;

  if (mode === null) return null;

  return (
    <View className="flex-1 bg-[#fcfaf5]">
      <StatusBar barStyle="dark-content" />

      {/* Mode Dropdown Modal */}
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
                style={{ top: 72 + offlineHeaderExtra }}
              >
                {MODES.map((m, index) => (
                  <TouchableOpacity
                    key={m.key}
                    onPress={() => switchMode(m.key)}
                    className={`px-4 py-3 flex-row items-center justify-between ${
                      index < MODES.length - 1 ? "border-b border-black/10" : ""
                    } ${mode === m.key ? "bg-primary/20" : ""}`}
                    style={{ minWidth: 140 }}
                  >
                    <Text
                      className={`font-medium ${
                        mode === m.key ? "text-primary-light" : "text-[#17130b]"
                      }`}
                    >
                      {m.label}
                    </Text>
                    {mode === m.key && (
                      <MaterialIcons
                        name="check"
                        size={18}
                        color={colors.primary.light}
                      />
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Animated Header */}
      <Animated.View
        style={[headerAnimatedStyle]}
        onLayout={(event) => {
          const height = event.nativeEvent.layout.height;
          if (height > 0) setHeaderHeight(height);
        }}
        className="absolute top-0 left-0 right-0 z-50 bg-[#fcfaf5]"
      >
        {/* Header with Search and Mode Selector */}
        <View
          className="px-4 pb-2"
          style={{ paddingTop: 56 + offlineHeaderExtra }}
        >
          <View className="flex-row items-center gap-3">
            <View className="flex-1 flex-row items-center bg-white rounded-xl border border-amber-700/30 px-3 gap-2">
              <MaterialIcons name="search" size={20} color="#525252" />
              <TextInput
                ref={searchInputRef}
                value={searchQuery}
                onChangeText={onSearchChange}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => setIsSearchFocused(false)}
                placeholder="Search audios..."
                placeholderTextColor="#525252"
                className="flex-1 py-3 text-sm text-[#17130b]"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel="Search audios"
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  onPress={clearSearch}
                  accessibilityLabel="Clear search"
                >
                  <MaterialIcons name="close" size={18} color="#525252" />
                </TouchableOpacity>
              )}
            </View>

            {/* Mode Selector Button */}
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
        </View>
      </Animated.View>

      {/* Content */}
      {loading ? (
        <View
          className="items-center justify-center flex-1"
          style={{ paddingTop: headerHeight }}
        >
          <ActivityIndicator size="large" color={colors.primary.light} />
          <Text className="mt-3 text-[#8b8375]">Loading audios...</Text>
        </View>
      ) : error ? (
        <View
          className="items-center justify-center flex-1 px-8"
          style={{ paddingTop: headerHeight }}
        >
          <View className="h-20 w-20 items-center justify-center rounded-full bg-gold-500/15 border border-gold-500/25">
            <MaterialIcons name="cloud-off" size={36} color="#b45309" />
          </View>
          <Text className="mt-5 text-xl font-bold text-center text-[#17130b]">
            Sorry, we could not load the audios
          </Text>
          <Text className="mt-2 text-sm leading-6 text-center text-[#665f52]">
            Something went wrong while fetching audios. Please check your
            internet connection and try again.
          </Text>
          <TouchableOpacity
            onPress={() => loadAudios()}
            className="px-6 py-3 mt-6 rounded-full bg-amber-700"
            accessibilityRole="button"
          >
            <Text className="font-semibold text-white">Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <Animated.FlatList
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onTouchEnd={() => Keyboard.dismiss()}
          data={audios}
          keyExtractor={(item) => item.$id}
          renderItem={renderItem}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={renderBulkDownloadHeader}
          ListFooterComponent={renderFooter}
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <MaterialIcons name="search-off" size={48} color="#8b8375" />
              <Text className="mt-3 text-[#8b8375]">No audios found</Text>
            </View>
          }
          contentContainerStyle={{
            paddingTop: headerHeight,
            paddingBottom: miniPlayerPadding,
          }}
          showsVerticalScrollIndicator={false}
        />
      )}

      <MiniPlayer />

      {/* Shuffle FAB */}
      {!loading && !error && audios.length > 0 && (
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
              isShuffled ? "Turn shuffle off" : "Shuffle list"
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
  );
}
