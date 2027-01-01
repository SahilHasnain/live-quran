import { colors } from "@/constants/theme";
import { QuranMode, useTrackPlayer } from "@/contexts/TrackPlayerContext";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

const MODES: { key: QuranMode; label: string }[] = [
  {
    key: "tilawat",
    label: "Tilawat",
  },
  {
    key: "translation",
    label: "Translation",
  },
  {
    key: "tafseer",
    label: "Tafseer",
  },
];

// Live stream is temporarily unavailable while we work on it.
const LIVE_SERVICE_AVAILABLE = false;

export default function LiveWebScreen() {
  const {
    isLivePlaying,
    isLiveBuffering,
    isLiveLoading,
    liveError,
    currentMode,
    playLive,
    pauseLive,
    switchMode,
  } = useTrackPlayer();
  const [hoveredMode, setHoveredMode] = useState<QuranMode | null>(null);

  const activeMode = MODES.find((mode) => mode.key === currentMode) ?? MODES[0];

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      className="flex-1"
      contentContainerStyle={{ flexGrow: 1 }}
    >
      <View className="flex-1 px-10 py-10">
        <View className="mb-8 flex-row items-start justify-between">
          <View className="max-w-[640px]">
            <Text className="text-4xl font-bold leading-[48px] text-[#17130b]">
              Live
            </Text>
          </View>

          {isLivePlaying && (
            <View className="flex-row items-center gap-2.5 rounded-full border border-primary bg-primary px-5 py-3">
              <View className="h-2.5 w-2.5 rounded-full bg-[#17130b]" />
              <Text className="text-sm font-semibold tracking-[1.8px] text-[#17130b]">
                Live
              </Text>
            </View>
          )}
        </View>

        <View className="flex-row gap-8">
          <View className="flex-1 overflow-hidden rounded-[32px] border border-black/10 bg-white">
            <View className="relative p-8">
              <View className="absolute right-[-40px] top-[-20px] h-[220px] w-[220px] rounded-full bg-gold-400/10" />
              <View className="absolute bottom-[-80px] left-[-20px] h-[240px] w-[240px] rounded-full bg-amber-400/10" />

              <View className="relative">
                <View className="mb-8 flex-row items-center justify-between">
                  <View>
                    <Text className="text-3xl font-bold text-[#17130b]">
                      {activeMode.label} Radio
                    </Text>
                  </View>

                  <View className="h-24 w-24 items-center justify-center rounded-3xl border border-gold-500/25 bg-gold-500/15">
                    <Ionicons
                      name="radio"
                      size={48}
                      color={colors.primary.dark}
                    />
                  </View>
                </View>

                {!LIVE_SERVICE_AVAILABLE ? (
                  <View className="rounded-[28px] border border-gold-500/25 bg-[#f4efe4] p-6">
                    <View className="flex-row items-center">
                      <View className="mr-4 h-12 w-12 items-center justify-center rounded-full bg-gold-500/15">
                        <MaterialIcons
                          name="construction"
                          size={26}
                          color={colors.primary.dark}
                        />
                      </View>
                      <View className="flex-1">
                        <Text className="text-lg font-semibold text-[#17130b]">
                          Service Unavailable
                        </Text>
                        <Text className="mt-1 text-sm leading-5 text-[#665f52]">
                          We are working on this. The live service is currently
                          unavailable. Please check back soon.
                        </Text>
                      </View>
                    </View>
                  </View>
                ) : liveError ? (
                  <View className="rounded-[28px] border border-red-500/30 bg-red-500/10 p-6">
                    <View className="flex-row items-center">
                      <View className="mr-4 h-12 w-12 items-center justify-center rounded-full bg-red-500/15">
                        <MaterialIcons
                          name="error-outline"
                          size={26}
                          color={colors.status.error}
                        />
                      </View>
                      <View className="flex-1">
                        <Text className="text-lg font-semibold text-[#17130b]">
                          Live stream unavailable
                        </Text>
                        <Text className="mt-1 text-sm text-red-700">
                          {liveError.message}
                        </Text>
                      </View>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={() => {
                      void (isLivePlaying ? pauseLive() : playLive());
                    }}
                    disabled={isLiveLoading}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isLivePlaying ? "Pause live" : "Play live"
                    }
                    className="rounded-[28px] border border-black/10 bg-[#f4efe4] p-6"
                  >
                    <View className="mb-8 flex-row items-center">
                      <View
                        className={`mr-4 h-3 w-3 rounded-full ${
                          isLivePlaying
                            ? "bg-[#dc2626]"
                            : isLiveBuffering
                              ? "bg-gold-500"
                              : "bg-[#8b8375]"
                        }`}
                      />
                      <Text className="text-sm font-medium text-[#665f52]">
                        {isLivePlaying
                          ? "Streaming now"
                          : isLiveBuffering
                            ? "Buffering stream"
                            : "Ready to start"}
                      </Text>
                    </View>

                    <View className="flex-row items-center justify-between">
                      <View className="h-20 w-20 items-center justify-center rounded-full bg-gold-500">
                        {isLiveLoading ? (
                          <ActivityIndicator size="small" color="#17130b" />
                        ) : (
                          <MaterialIcons
                            name={isLivePlaying ? "pause" : "play-arrow"}
                            size={42}
                            color="#17130b"
                          />
                        )}
                      </View>

                      <View className="ml-6 flex-1">
                        <Text className="text-2xl font-semibold text-[#17130b]">
                          {isLivePlaying
                            ? "Listening live"
                            : "Tap to start listening"}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>

          <View className="w-[380px]">
            {MODES.map((mode) => {
              const isActive = mode.key === currentMode;
              const isHovered = hoveredMode === mode.key;

              return (
                <TouchableOpacity
                  key={mode.key}
                  onPress={() => {
                    if (!LIVE_SERVICE_AVAILABLE) return;
                    void switchMode(mode.key);
                  }}
                  disabled={!LIVE_SERVICE_AVAILABLE}
                  onPressIn={() => setHoveredMode(mode.key)}
                  onPressOut={() => setHoveredMode(null)}
                  className={`mb-4 rounded-[28px] border p-5 ${
                    isActive
                      ? "border-gold-400/40 bg-gold-500/10"
                      : "border-black/10 bg-white"
                  } ${!LIVE_SERVICE_AVAILABLE ? "opacity-50" : ""}`}
                >
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-4">
                      <Text
                        className={`text-xl font-semibold ${
                          isActive ? "text-gold-700" : "text-[#17130b]"
                        }`}
                      >
                        {mode.label}
                      </Text>
                    </View>
                    <Ionicons
                      name={isActive || isHovered ? "radio" : "radio-outline"}
                      size={24}
                      color={isActive ? colors.primary.dark : "#8b8375"}
                    />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </ScrollView>
  );
}
