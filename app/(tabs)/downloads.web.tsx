import { MiniPlayer } from "@/components/MiniPlayer";
import { colors } from "@/constants/theme";
import { useTrackPlayer } from "@/contexts/TrackPlayerContext";
import { formatDuration, type AudioMode } from "@/services/appwrite";
import {
  downloadManager,
  type DownloadedAudio,
} from "@/services/downloadManager";
import { MaterialIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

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

function formatFileSize(bytes: number): string | null {
  if (!bytes || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  return mb >= 1
    ? `${mb.toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function DownloadsWebScreen() {
  const { playTrack, currentTrack, isBrowsePlaying, play, pauseBrowse } =
    useTrackPlayer();
  const [mode, setMode] = useState<ModeFilter>("all");
  const [downloads, setDownloads] = useState<DownloadedAudio[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const loadDownloads = useCallback(async () => {
    if (Platform.OS !== "web") {
      await downloadManager.initialize();
    }
    setDownloads(downloadManager.getAllDownloads());
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadDownloads();
    }, [loadDownloads]),
  );

  const filteredDownloads = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return downloads.filter(
      (item) =>
        (mode === "all" || item.mode === mode) &&
        (query.length === 0 || item.title.toLowerCase().includes(query)),
    );
  }, [downloads, mode, searchQuery]);

  const handlePlay = (item: DownloadedAudio) => {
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
        fileId: item.localUri,
        thumbnail: item.thumbnail || null,
        youtubeId: "",
        uploader: null,
      },
      item.mode,
    );
  };

  const handleDelete = async (item: DownloadedAudio) => {
    const confirmed =
      typeof window === "undefined" ||
      window.confirm(`Delete "${item.title}" from downloads?`);
    if (!confirmed) return;

    const success = await downloadManager.deleteDownload(item.id);
    if (success) {
      setDownloads(downloadManager.getAllDownloads());
    }
  };

  const switchMode = (newMode: ModeFilter) => {
    setMode(newMode);
  };

  return (
    <View className="flex-1">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          padding: 40,
          paddingTop: 45,
          paddingBottom: currentTrack ? 140 : 48,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View className="mb-8 flex-row items-start justify-between gap-6">
          <View className="max-w-[700px] flex-1">
            <Text className="text-4xl font-bold leading-[48px] text-[#17130b]">
              Downloads
            </Text>
            <Text className="mt-2 text-sm text-[#8b8375]">
              Your saved audios for offline listening
            </Text>
          </View>

          <View className="w-[360px] rounded-[28px] border border-black/10 bg-white p-5">
            <View className="flex-row items-center rounded-2xl border border-black/10 bg-[#f4efe4] px-4">
              <MaterialIcons name="search" size={20} color="#8b8375" />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search downloads..."
                placeholderTextColor="#8b8375"
                className="flex-1 py-4 pl-3 text-sm text-[#17130b]"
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
          </View>
        </View>

        <View className="mb-8 flex-row gap-3">
          {MODE_FILTERS.map((item) => (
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
            <Text className="mt-4 text-[#8b8375]">Loading downloads...</Text>
          </View>
        ) : filteredDownloads.length === 0 ? (
          <View className="rounded-[28px] border border-black/10 bg-white p-12">
            <MaterialIcons name="download-done" size={52} color="#8b8375" />
            <Text className="mt-4 text-xl font-semibold text-[#17130b]">
              No downloads yet
            </Text>
            <Text className="mt-2 text-sm text-[#8b8375]">
              Offline downloads are stored on your device and available in the
              mobile app.
            </Text>
          </View>
        ) : (
          <View className="flex-row flex-wrap justify-between">
            {filteredDownloads.map((item) => {
              const isCurrentlyPlaying =
                currentTrack?.id === item.id && isBrowsePlaying;
              const fileSizeLabel = formatFileSize(item.fileSize);
              return (
                <View
                  key={item.id}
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
                        <View className="mt-3 flex-row items-center gap-1.5">
                          <MaterialIcons
                            name="check-circle"
                            size={16}
                            color={colors.primary.dark}
                          />
                          <Text className="text-xs font-semibold text-gold-600">
                            Saved
                          </Text>
                          <Text className="text-xs text-[#8b8375]">
                            · {getModeLabel(item.mode)}
                          </Text>
                        </View>
                      </View>

                      <View className="mt-4 flex-row items-center justify-between">
                        <Text className="text-sm text-[#8b8375]">
                          {formatDuration(item.duration)}
                          {fileSizeLabel ? ` · ${fileSizeLabel}` : ""}
                        </Text>
                        <View className="flex-row items-center gap-2">
                          <TouchableOpacity
                            onPress={() => void handleDelete(item)}
                            className="h-10 w-10 items-center justify-center rounded-full bg-black/5"
                            accessibilityLabel={`Delete ${item.title}`}
                          >
                            <MaterialIcons
                              name="delete-outline"
                              size={20}
                              color="#dc2626"
                            />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => handlePlay(item)}
                            className="h-10 w-10 items-center justify-center"
                            accessibilityLabel={`Play ${item.title}`}
                          >
                            <MaterialIcons
                              name={
                                isCurrentlyPlaying
                                  ? "equalizer"
                                  : "play-circle-filled"
                              }
                              size={30}
                              color={colors.primary.dark}
                            />
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <MiniPlayer />
    </View>
  );
}
