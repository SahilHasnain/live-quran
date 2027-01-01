import { MiniPlayer } from "@/components/MiniPlayer";
import { colors } from "@/constants/theme";
import { useTrackPlayer } from "@/contexts/TrackPlayerContext";
import {
  fetchAudios,
  formatDuration,
  getAudioViewUrl,
  getThumbnailUrl,
  type AudioMode,
  type QuranAudio,
} from "@/services/appwrite";
import { playbackQueueOrigin } from "@/services/playbackOrigin";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

const PAGE_SIZE = 25;
const MODE_KEY = "@mode_browse";

function shuffleArray<T>(items: T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function getFeaturedAudios(
  items: QuranAudio[],
  mode: AudioMode | null,
): QuranAudio[] {
  if (items.length <= 3) return items;

  const now = new Date();
  const dayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}-${mode ?? "tilawat"}`;
  const seed = hashString(dayKey);
  const step = Math.max(1, Math.floor(items.length / 3));
  const start = seed % items.length;
  const selected: QuranAudio[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < items.length && selected.length < 3; i += 1) {
    const index = (start + i * step) % items.length;
    const item = items[index];
    if (usedIds.has(item.$id)) continue;
    usedIds.add(item.$id);
    selected.push(item);
  }

  if (selected.length < 3) {
    for (const item of items) {
      if (usedIds.has(item.$id)) continue;
      usedIds.add(item.$id);
      selected.push(item);
      if (selected.length === 3) break;
    }
  }

  return selected;
}

const MODES: { key: AudioMode; label: string; blurb: string }[] = [
  {
    key: "tilawat",
    label: "Tilawat",
    blurb: "Recitation",
  },
  {
    key: "translation",
    label: "Translation",
    blurb: "Translation",
  },
  {
    key: "tafseer",
    label: "Tafseer",
    blurb: "Tafseer",
  },
];

export default function BrowseWebScreen() {
  const {
    playTrack,
    currentTrack,
    isBrowsePlaying,
    play,
    pauseBrowse,
    isBrowseEnded,
    isAutoplay,
  } = useTrackPlayer();
  const [mode, setMode] = useState<AudioMode | null>(null);
  const [audios, setAudios] = useState<QuranAudio[]>([]);
  const [orderedAudios, setOrderedAudios] = useState<QuranAudio[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [isShuffled, setIsShuffled] = useState(false);
  const [audioProgress, setAudioProgress] = useState<Record<string, number>>(
    {},
  );
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  useEffect(() => {
    if (!isBrowseEnded) return;
    const { isAutoplay, audios, currentTrack, mode, playTrack } =
      autoplayRef.current;
    if (!isAutoplay || !currentTrack) return;
    if (playbackQueueOrigin.current !== "browse") return;
    const currentIndex = audios.findIndex(
      (audio) => audio.$id === currentTrack.id,
    );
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

  useEffect(() => {
    AsyncStorage.getItem(MODE_KEY).then((saved) => {
      setMode((saved as AudioMode) || "tilawat");
    });
  }, []);

  useEffect(() => {
    if (mode === null) return;
    const loadAudios = async () => {
      try {
        setLoading(true);
        const result = await fetchAudios(mode, PAGE_SIZE, 0, activeSearch);
        setOrderedAudios(result.documents);
        setAudios(
          isShuffled ? shuffleArray(result.documents) : result.documents,
        );
        setTotal(result.total);
        setError(null);
      } catch (fetchError) {
        console.error("[Browse:web] Fetch error:", fetchError);
        setError("Failed to load audios. Please try again.");
      } finally {
        setLoading(false);
      }
    };
    loadAudios();
  }, [activeSearch, isShuffled, mode, retryKey]);

  useEffect(() => {
    if (audios.length === 0) return;
    const keys = audios.map((audio) => `@audio_progress_${audio.$id}`);
    AsyncStorage.multiGet(keys).then((pairs) => {
      const map: Record<string, number> = {};
      pairs.forEach(([key, value]) => {
        if (!value) return;
        try {
          const { position, duration } = JSON.parse(value);
          if (duration > 0) {
            map[key.replace("@audio_progress_", "")] = Math.min(
              (position / duration) * 100,
              100,
            );
          }
        } catch {
          // ignore malformed entries
        }
      });
      setAudioProgress(map);
    });
  }, [audios]);

  const featured = useMemo(
    () => getFeaturedAudios(orderedAudios, mode),
    [mode, orderedAudios],
  );

  const onSearchChange = (text: string) => {
    setSearchQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setActiveSearch(text), 350);
  };

  const switchMode = (newMode: AudioMode) => {
    if (newMode === mode) return;
    setMode(newMode);
    AsyncStorage.setItem(MODE_KEY, newMode);
  };

  const handleShuffle = () => {
    if (isShuffled) {
      setAudios(orderedAudios);
      setIsShuffled(false);
      return;
    }

    setAudios(shuffleArray(orderedAudios));
    setIsShuffled(true);
  };

  const handlePlay = (item: QuranAudio) => {
    playbackQueueOrigin.current = "browse";
    if (currentTrack?.id === item.$id && isBrowsePlaying) {
      void pauseBrowse();
      return;
    }
    if (currentTrack?.id === item.$id && !isBrowsePlaying) {
      void play();
      return;
    }
    void playTrack(
      {
        id: item.$id,
        title: item.title,
        duration: item.duration,
        fileId: item.fileId,
        thumbnail: item.thumbnail,
        youtubeId: item.youtubeId,
        uploader: item.uploader,
      },
      mode ?? "tilawat",
    );
  };

  const loadMore = async () => {
    if (loadingMore || audios.length >= total || mode === null) return;
    try {
      setLoadingMore(true);
      const result = await fetchAudios(
        mode,
        PAGE_SIZE,
        audios.length,
        activeSearch,
      );
      setOrderedAudios((prev) => {
        const merged = [...prev, ...result.documents];
        setAudios(isShuffled ? shuffleArray(merged) : merged);
        return merged;
      });
    } catch (fetchError) {
      console.error("[Browse:web] Load more error:", fetchError);
    } finally {
      setLoadingMore(false);
    }
  };

  if (mode === null) return null;

  return (
    <View className="flex-1 bg-transparent">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        className="flex-1"
        contentContainerStyle={{
          padding: 40,
          paddingTop: 45,
          paddingBottom: currentTrack ? 180 : 110,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View className="mb-8 flex-row items-start justify-between">
          <View className="max-w-[680px]">
            <Text className="text-4xl font-bold leading-[48px] text-[#17130b]">
              Browse
            </Text>
          </View>

          <View className="w-[340px] rounded-[28px] border border-black/10 bg-white p-5">
            <View className="flex-row items-center gap-3">
              <View className="flex-1 flex-row items-center rounded-2xl border border-black/10 bg-[#f4efe4] px-4">
                <MaterialIcons name="search" size={20} color="#8b8375" />
                <TextInput
                  value={searchQuery}
                  onChangeText={onSearchChange}
                  placeholder="Search audios..."
                  placeholderTextColor="#737373"
                  className="flex-1 py-4 pl-3 text-sm text-[#17130b]"
                />
              </View>
            </View>
          </View>
        </View>

        <View className="mb-10 flex-row gap-4">
          {MODES.map((item) => {
            const isActive = item.key === mode;
            return (
              <TouchableOpacity
                key={item.key}
                onPress={() => switchMode(item.key)}
                className={`w-[250px] rounded-[28px] border p-5 ${
                  isActive
                    ? "border-gold-400/40 bg-gold-500/10"
                    : "border-black/10 bg-white"
                }`}
              >
                <Text
                  className={`text-xl font-semibold ${
                    isActive ? "text-[#17130b]" : "text-[#665f52]"
                  }`}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading ? (
          <View className="items-center justify-center py-24">
            <ActivityIndicator size="large" color={colors.primary.light} />
            <Text className="mt-4 text-[#8b8375]">Loading library...</Text>
          </View>
        ) : error ? (
          <View className="items-center rounded-[28px] border border-black/10 bg-white px-8 py-12">
            <View className="h-16 w-16 items-center justify-center rounded-full bg-gold-500/15 border border-gold-500/25">
              <MaterialIcons name="cloud-off" size={32} color="#b45309" />
            </View>
            <Text className="mt-5 text-xl font-bold text-center text-[#17130b]">
              Sorry, we could not load the audios
            </Text>
            <Text className="mt-2 max-w-[440px] text-sm leading-6 text-center text-[#665f52]">
              Something went wrong while fetching audios. Please check your
              internet connection and try again.
            </Text>
            <TouchableOpacity
              onPress={() => setRetryKey((key) => key + 1)}
              className="mt-6 rounded-full bg-amber-700 px-6 py-3"
              accessibilityRole="button"
            >
              <Text className="font-semibold text-white">Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {featured.length > 0 && (
              <View className="mb-10">
                <Text className="mb-5 text-sm font-semibold text-[#17130b]">
                  Featured
                </Text>
                <View className="flex-row gap-5">
                  {featured.map((item) => {
                    const thumbnailUri =
                      item.thumbnail || getThumbnailUrl(item.youtubeId);
                    const isActive =
                      currentTrack?.id === item.$id && isBrowsePlaying;
                    return (
                      <TouchableOpacity
                        key={item.$id}
                        onPress={() => handlePlay(item)}
                        activeOpacity={0.85}
                        className="flex-1 overflow-hidden rounded-[30px] border border-black/10 bg-white"
                      >
                        <View style={{ aspectRatio: 16 / 9 }}>
                          <Image
                            source={{ uri: thumbnailUri }}
                            style={StyleSheet.absoluteFillObject}
                            contentFit="cover"
                            transition={200}
                          />
                        </View>
                        <View className="p-6">
                          <Text
                            className="text-xl font-semibold text-[#17130b]"
                            numberOfLines={2}
                          >
                            {item.title}
                          </Text>
                          <View className="mt-5 flex-row items-center justify-between gap-2">
                            <Text className="text-sm text-[#8b8375]">
                              {formatDuration(item.duration)}
                            </Text>
                            <MaterialIcons
                              name={
                                isActive ? "equalizer" : "play-circle-filled"
                              }
                              size={28}
                              color={
                                isActive ? colors.primary.light : "#d4d4d4"
                              }
                            />
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            <Text className="mb-5 text-sm font-semibold text-[#17130b]">
              All Audios
            </Text>

            <View className="flex-row flex-wrap justify-between">
              {audios.map((item) => {
                const thumbnailUri =
                  item.thumbnail || getThumbnailUrl(item.youtubeId);
                const isCurrentlyPlaying =
                  currentTrack?.id === item.$id && isBrowsePlaying;
                const progressPercent = audioProgress[item.$id] ?? 0;

                return (
                  <View
                    key={item.$id}
                    className="mb-6 overflow-hidden rounded-[26px] border border-black/10 bg-white"
                    style={{ width: "32%" }}
                  >
                    <TouchableOpacity
                      activeOpacity={0.9}
                      onPress={() => handlePlay(item)}
                    >
                      <View style={{ aspectRatio: 16 / 9 }}>
                        <Image
                          source={{ uri: thumbnailUri }}
                          style={StyleSheet.absoluteFillObject}
                          contentFit="cover"
                          transition={200}
                        />
                        {progressPercent > 0 && (
                          <View className="absolute bottom-0 left-0 right-0 h-1 bg-black/10">
                            <View
                              className="h-full bg-amber-700"
                              style={{ width: `${progressPercent}%` }}
                            />
                          </View>
                        )}
                      </View>
                    </TouchableOpacity>

                    <View className="p-5">
                      <Text
                        className={`text-base font-semibold ${
                          isCurrentlyPlaying
                            ? "text-primary-light"
                            : "text-[#17130b]"
                        }`}
                        numberOfLines={2}
                      >
                        {item.title}
                      </Text>
                      <View className="mt-3 flex-row items-center justify-between">
                        <Text className="text-sm text-[#8b8375]">
                          {formatDuration(item.duration)}
                        </Text>
                        <MaterialIcons
                          name={
                            isCurrentlyPlaying
                              ? "equalizer"
                              : "play-circle-filled"
                          }
                          size={22}
                          color={
                            isCurrentlyPlaying
                              ? colors.primary.light
                              : "#d4d4d4"
                          }
                        />
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>

            {audios.length < total && (
              <TouchableOpacity
                onPress={() => void loadMore()}
                className="mt-2 self-center rounded-full border border-black/10 bg-black/5 px-6 py-3"
              >
                {loadingMore ? (
                  <ActivityIndicator
                    size="small"
                    color={colors.primary.light}
                  />
                ) : (
                  <Text className="text-sm font-semibold text-[#17130b]">
                    Load More
                  </Text>
                )}
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>

      <MiniPlayer />

      {/* Shuffle FAB */}
      {!loading && !error && audios.length > 0 && (
        <View
          style={{
            position: "fixed",
            right: 40,
            bottom: currentTrack ? 216 : 32,
            zIndex: 40,
          }}
        >
          <TouchableOpacity
            onPress={handleShuffle}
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
