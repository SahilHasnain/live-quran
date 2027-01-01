import { MiniPlayer } from "@/components/MiniPlayer";
import { colors } from "@/constants/theme";
import { useTrackPlayer } from "@/contexts/TrackPlayerContext";
import { formatDuration, type AudioMode } from "@/services/appwrite";
import { historyManager, type HistoryEntry } from "@/services/historyManager";
import {
  playbackQueueOrigin,
  playbackTrackModes,
} from "@/services/playbackOrigin";
import { MaterialIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

const MODE_KEY = "@mode_history";
const MODES: { key: AudioMode; label: string }[] = [
  { key: "tilawat", label: "Tilawat" },
  { key: "translation", label: "Translation" },
  { key: "tafseer", label: "Tafseer" },
];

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

export default function HistoryWebScreen() {
  const { playTrack, currentTrack, isBrowsePlaying, play, pauseBrowse } =
    useTrackPlayer();
  const [mode, setMode] = useState<AudioMode | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [audioProgress, setAudioProgress] = useState<Record<string, number>>(
    {},
  );

  useEffect(() => {
    AsyncStorage.getItem(MODE_KEY).then((saved) => {
      setMode((saved as AudioMode) || "tilawat");
    });
  }, []);

  const loadHistory = useCallback(async () => {
    await historyManager.initialize();
    setHistory(historyManager.getAllHistory());
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadHistory();
    }, [loadHistory]),
  );

  const filteredHistory = useMemo(() => {
    const selectedMode = mode ?? "tilawat";
    return history.filter((item) => item.mode === selectedMode);
  }, [history, mode]);

  useEffect(() => {
    if (filteredHistory.length === 0) {
      setAudioProgress({});
      return;
    }
    const keys = filteredHistory.map((item) => `@audio_progress_${item.id}`);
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
  }, [filteredHistory]);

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

  const switchMode = (newMode: AudioMode) => {
    setMode(newMode);
    AsyncStorage.setItem(MODE_KEY, newMode);
  };

  if (mode === null) return null;

  return (
    <View className="flex-1">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        className="flex-1"
        contentContainerStyle={{
          padding: 40,
          paddingTop: 45,
          paddingBottom: currentTrack ? 140 : 48,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View className="mb-8 max-w-[700px]">
          <Text className="text-4xl font-bold leading-[48px] text-[#17130b]">
            History
          </Text>
          <Text className="mt-2 text-sm text-[#8b8375]">
            Recently played audios from Browse and Downloads
          </Text>
        </View>

        <View className="mb-8 flex-row gap-3">
          {MODES.map((item) => (
            <TouchableOpacity
              key={item.key}
              onPress={() => switchMode(item.key)}
              className={`rounded-full border px-5 py-2.5 ${
                mode === item.key
                  ? "border-gold-400/40 bg-gold-500/15"
                  : "border-black/10 bg-white"
              }`}
            >
              <Text
                className={`text-sm font-semibold ${
                  mode === item.key ? "text-gold-600" : "text-[#665f52]"
                }`}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {loading ? (
          <View className="items-center justify-center py-24">
            <ActivityIndicator size="large" color={colors.primary.dark} />
            <Text className="mt-4 text-[#8b8375]">Loading history...</Text>
          </View>
        ) : filteredHistory.length === 0 ? (
          <View className="rounded-[28px] border border-black/10 bg-white p-12">
            <MaterialIcons name="history" size={52} color="#8b8375" />
            <Text className="mt-4 text-xl font-semibold text-[#17130b]">
              No history yet
            </Text>
            <Text className="mt-2 text-sm text-[#8b8375]">
              Audios you play from Browse or Downloads will appear here
            </Text>
          </View>
        ) : (
          <View className="flex-row flex-wrap justify-between">
            {filteredHistory.map((item) => {
              const isCurrentlyPlaying =
                currentTrack?.id === item.id && isBrowsePlaying;
              const progressPercent = audioProgress[item.id] ?? 0;
              return (
                <TouchableOpacity
                  key={`${item.mode}-${item.id}`}
                  onPress={() => handlePlay(item)}
                  activeOpacity={0.85}
                  className="mb-6 overflow-hidden rounded-[28px] border border-black/10 bg-white"
                  style={{ width: "48.5%" }}
                >
                  <View className="flex-row">
                    <View style={{ width: "42%" }}>
                      <View style={{ width: "100%", aspectRatio: 16 / 9 }}>
                        <Image
                          source={
                            item.thumbnail
                              ? { uri: item.thumbnail }
                              : require("@/assets/images/icon.png")
                          }
                          style={StyleSheet.absoluteFillObject}
                          contentFit="cover"
                          transition={200}
                        />
                      </View>
                      {progressPercent > 0 && (
                        <View className="absolute bottom-0 left-0 right-0 h-1 bg-black/10">
                          <View
                            className="h-full bg-gold-500"
                            style={{ width: `${progressPercent}%` }}
                          />
                        </View>
                      )}
                    </View>

                    <View className="flex-1 justify-between p-6">
                      <View>
                        <Text
                          className={`text-lg font-semibold ${
                            isCurrentlyPlaying
                              ? "text-gold-600"
                              : "text-[#17130b]"
                          }`}
                          numberOfLines={2}
                        >
                          {item.title}
                        </Text>
                        <Text className="mt-3 text-sm text-[#8b8375]">
                          {formatPlayedAt(item.playedAt)}
                        </Text>
                      </View>

                      <View className="mt-4 flex-row items-center justify-between">
                        <Text className="text-sm text-[#8b8375]">
                          {formatDuration(item.duration)}
                        </Text>
                        <MaterialIcons
                          name={
                            isCurrentlyPlaying
                              ? "equalizer"
                              : "play-circle-filled"
                          }
                          size={28}
                          color={
                            isCurrentlyPlaying ? colors.primary.dark : "#a4772f"
                          }
                        />
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      <MiniPlayer />
    </View>
  );
}
