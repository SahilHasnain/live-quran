import { colors } from "@/constants/theme";
import { useOffline } from "@/contexts/OfflineContext";
import { useTabBarVisibility } from "@/contexts/TabBarVisibilityContext";
import { QuranMode, useTrackPlayer } from "@/contexts/TrackPlayerContext";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";

const MODES: { key: QuranMode; label: string }[] = [
  { key: "tilawat", label: "Tilawat" },
  { key: "translation", label: "Translation" },
  { key: "tafseer", label: "Tafseer" },
];

const SLEEP_TIMER_OPTIONS = [
  { minutes: 5, label: "5 min" },
  { minutes: 10, label: "10 min" },
  { minutes: 15, label: "15 min" },
  { minutes: 30, label: "30 min" },
  { minutes: 45, label: "45 min" },
  { minutes: 60, label: "1 hour" },
];

// Live stream is temporarily unavailable while we work on it.
const LIVE_SERVICE_AVAILABLE = false;

export default function Index() {
  const { showTabBar } = useTabBarVisibility();
  const { offlineHeaderExtra } = useOffline();
  const {
    isLivePlaying,
    isLiveBuffering,
    isLiveLoading,
    liveError,
    currentMode,
    playLive,
    pauseLive,
    switchMode,
    sleepTimerMinutes,
    sleepTimerRemaining,
    setSleepTimer,
    cancelSleepTimer,
  } = useTrackPlayer();
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [showSleepTimerMenu, setShowSleepTimerMenu] = useState(false);

  // Always show tab bar on Live screen
  useFocusEffect(
    useCallback(() => {
      showTabBar();
    }, [showTabBar]),
  );

  const getModeDisplayName = (mode: QuranMode) => {
    switch (mode) {
      case "tilawat":
        return "Tilawat Radio";
      case "tafseer":
        return "Tafseer Radio";
      case "translation":
        return "Translation Radio";
      default:
        return "Quran Radio";
    }
  };

  const getModeLabel = (mode: QuranMode) => {
    return MODES.find((m) => m.key === mode)?.label || "Tilawat";
  };

  const handleModeSwitch = (mode: QuranMode) => {
    if (!LIVE_SERVICE_AVAILABLE || mode === currentMode) return;
    switchMode(mode);
    setShowModeMenu(false);
  };

  const handleSleepTimerSelect = (minutes: number) => {
    setSleepTimer(minutes);
    setShowSleepTimerMenu(false);
  };

  const handleCancelSleepTimer = () => {
    cancelSleepTimer();
    setShowSleepTimerMenu(false);
  };

  const formatTimeRemaining = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  return (
    <View className="flex-1 bg-[#fcfaf5]">
      <Image
        source={require("@/assets/images/quran-bg-v3.png")}
        style={StyleSheet.absoluteFillObject}
        contentFit="cover"
      />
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
                className="absolute right-6 bg-white rounded-xl overflow-hidden shadow-lg border border-black/10"
                style={{ top: 116 + offlineHeaderExtra }}
              >
                {MODES.map((m, index) => (
                  <TouchableOpacity
                    key={m.key}
                    onPress={() => handleModeSwitch(m.key)}
                    disabled={isLiveLoading || !LIVE_SERVICE_AVAILABLE}
                    className={`px-4 py-3 flex-row items-center justify-between ${
                      index < MODES.length - 1 ? "border-b border-black/10" : ""
                    } ${currentMode === m.key ? "bg-primary/20" : ""} ${
                      isLiveLoading || !LIVE_SERVICE_AVAILABLE
                        ? "opacity-50"
                        : ""
                    }`}
                    style={{ minWidth: 140 }}
                  >
                    <Text
                      className={`font-medium ${
                        currentMode === m.key
                          ? "text-gold-600"
                          : "text-[#17130b]"
                      }`}
                    >
                      {m.label}
                    </Text>
                    {currentMode === m.key && (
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

      {/* Sleep Timer Modal */}
      <Modal
        visible={showSleepTimerMenu}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSleepTimerMenu(false)}
      >
        <TouchableWithoutFeedback onPress={() => setShowSleepTimerMenu(false)}>
          <View className="flex-1 bg-black/10">
            <TouchableWithoutFeedback>
              <View className="absolute bottom-60 right-6 bg-white rounded-xl overflow-hidden shadow-lg border border-black/10">
                {sleepTimerMinutes && (
                  <TouchableOpacity
                    onPress={handleCancelSleepTimer}
                    className="px-4 py-3 flex-row items-center justify-between border-b border-black/10 bg-red-500/10"
                    style={{ minWidth: 160 }}
                  >
                    <Text className="font-medium text-red-600">
                      Cancel Timer
                    </Text>
                    <MaterialIcons name="close" size={18} color="#dc2626" />
                  </TouchableOpacity>
                )}
                {SLEEP_TIMER_OPTIONS.map((option, index) => (
                  <TouchableOpacity
                    key={option.minutes}
                    onPress={() => handleSleepTimerSelect(option.minutes)}
                    className={`px-4 py-3 flex-row items-center justify-between ${
                      index < SLEEP_TIMER_OPTIONS.length - 1 ||
                      sleepTimerMinutes
                        ? "border-b border-black/10"
                        : ""
                    } ${sleepTimerMinutes === option.minutes ? "bg-primary/20" : ""}`}
                    style={{ minWidth: 160 }}
                  >
                    <Text
                      className={`font-medium ${
                        sleepTimerMinutes === option.minutes
                          ? "text-gold-600"
                          : "text-[#17130b]"
                      }`}
                    >
                      {option.label}
                    </Text>
                    {sleepTimerMinutes === option.minutes && (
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

      {/* Loading Overlay */}
      {isLiveLoading && (
        <View className="absolute inset-0 bg-[#fcfaf5] z-50 items-center justify-center">
          <View className="items-center px-8">
            <View className="mb-6 h-20 w-20 items-center justify-center rounded-3xl bg-gold-500/15 border border-gold-500/25">
              <Ionicons name="radio" size={40} color={colors.primary.dark} />
            </View>
            <ActivityIndicator size="large" color={colors.primary.dark} />
            <Text className="mt-4 text-lg font-semibold text-[#17130b] text-center">
              Loading {getModeDisplayName(currentMode)}...
            </Text>
            <Text className="mt-2 text-sm text-[#665f52]">Please wait</Text>
          </View>
        </View>
      )}

      {/* Header */}
      <View
        className="px-6 pb-4"
        style={{ paddingTop: 56 + offlineHeaderExtra }}
      >
        <View className="flex-row items-center justify-between">
          <View>
            <Text className="text-xl font-bold text-[#17130b]">
              Quran Radio
            </Text>
            {/* Status Badge Below Text */}
            {isLivePlaying && (
              <View className="mt-1.5 self-start px-2.5 py-0.5 rounded-full flex-row items-center border bg-primary border-primary">
                <View className="w-1.5 h-1.5 mr-1.5 rounded-full bg-[#17130b]" />
                <Text className="text-[10px] font-bold tracking-wider text-[#17130b]">
                  Live
                </Text>
              </View>
            )}
          </View>

          <View className="flex-row items-center gap-3">
            {/* Mode Selector Button */}
            <TouchableOpacity
              onPress={() => setShowModeMenu(!showModeMenu)}
              disabled={isLiveLoading || !LIVE_SERVICE_AVAILABLE}
              className={`bg-amber-700 px-4 py-2.5 rounded-xl flex-row items-center gap-2 ${
                isLiveLoading || !LIVE_SERVICE_AVAILABLE ? "opacity-50" : ""
              }`}
              accessibilityLabel="Select mode"
            >
              <Text className="text-sm font-semibold text-white">
                {getModeLabel(currentMode)}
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

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 220 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Now Playing Card */}
        <TouchableOpacity
          onPress={() => {
            if (!LIVE_SERVICE_AVAILABLE) return;
            void (isLivePlaying ? pauseLive() : playLive());
          }}
          disabled={isLiveLoading || !LIVE_SERVICE_AVAILABLE}
          activeOpacity={LIVE_SERVICE_AVAILABLE ? 0.85 : 1}
          accessibilityRole="button"
          accessibilityLabel={
            !LIVE_SERVICE_AVAILABLE
              ? "Live service currently unavailable"
              : liveError
                ? "Try again"
                : isLivePlaying
                  ? "Pause live"
                  : "Play live"
          }
          className="mx-6 mt-6 rounded-3xl border border-black/10 bg-white p-6 shadow-sm"
        >
          {!LIVE_SERVICE_AVAILABLE ? (
            <View className="items-center py-6">
              <View className="mb-5 h-20 w-20 items-center justify-center rounded-full bg-gold-500/15 border border-gold-500/25">
                <MaterialIcons
                  name="construction"
                  size={40}
                  color={colors.primary.dark}
                />
              </View>
              <Text className="mb-3 text-2xl font-bold text-center text-[#17130b]">
                Service Unavailable
              </Text>
              <Text className="px-4 text-base leading-6 text-center text-[#665f52]">
                We are working on this. The live service is currently
                unavailable. Please check back soon.
              </Text>
            </View>
          ) : liveError ? (
            <View className="items-center py-4">
              <View className="mb-4 h-20 w-20 items-center justify-center rounded-full bg-red-500/10">
                <MaterialIcons
                  name="error-outline"
                  size={44}
                  color={colors.status.error}
                />
              </View>
              <Text className="mb-2 text-lg font-semibold text-center text-[#17130b]">
                Connection Error
              </Text>
              <Text className="px-4 mb-6 text-sm text-center text-[#665f52]">
                {liveError.message}
              </Text>
              <View className="px-8 py-3 rounded-full bg-primary">
                {isLiveLoading ? (
                  <ActivityIndicator color="#17130b" />
                ) : (
                  <Text className="text-base font-semibold text-[#17130b]">
                    Tap to Try Again
                  </Text>
                )}
              </View>
            </View>
          ) : (
            <View className="items-center py-4">
              <View className="mb-5 h-24 w-24 items-center justify-center rounded-[28px] bg-gold-500/15 border border-gold-500/25">
                <Ionicons name="radio" size={48} color={colors.primary.dark} />
              </View>
              <Text className="text-2xl font-bold text-center text-[#17130b]">
                {getModeDisplayName(currentMode)}
              </Text>
              <View className="mt-3 flex-row items-center gap-2 rounded-full bg-[#f4efe4] px-3.5 py-1.5">
                <View
                  className={`h-2 w-2 rounded-full ${
                    isLivePlaying
                      ? "bg-[#dc2626]"
                      : isLiveBuffering
                        ? "bg-gold-500"
                        : "bg-[#8b8375]"
                  }`}
                />
                <Text className="text-sm font-medium text-[#665f52]">
                  {isLiveBuffering
                    ? "Buffering stream..."
                    : isLivePlaying
                      ? "Streaming live"
                      : "Tap to listen live"}
                </Text>
              </View>
            </View>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* Fixed Play/Pause and Sleep Timer Buttons at Bottom Right */}
      <View className="absolute pb-8 bottom-24 right-6 items-end gap-3">
        {/* Sleep Timer Button */}
        <TouchableOpacity
          onPress={() => setShowSleepTimerMenu(!showSleepTimerMenu)}
          className={`bg-white px-4 py-3 rounded-full flex-row items-center gap-2 shadow-md ${
            sleepTimerMinutes
              ? "border-2 border-gold-500"
              : "border border-black/10"
          }`}
          accessibilityLabel="Sleep timer"
        >
          <MaterialIcons
            name="bedtime"
            size={20}
            color={sleepTimerMinutes ? colors.primary.dark : "#665f52"}
          />
          <Text
            className={`text-sm font-semibold ${
              sleepTimerMinutes ? "text-gold-700" : "text-[#17130b]"
            }`}
          >
            {sleepTimerRemaining !== null
              ? `Timer · ${formatTimeRemaining(sleepTimerRemaining)}`
              : "Timer"}
          </Text>
        </TouchableOpacity>

        {/* Play/Pause Button */}
        <TouchableOpacity
          onPress={isLivePlaying ? pauseLive : playLive}
          disabled={isLiveLoading || !LIVE_SERVICE_AVAILABLE}
          className={`w-16 h-16 rounded-full items-center justify-center bg-primary border border-black/5 shadow-lg ${
            isLiveLoading || !LIVE_SERVICE_AVAILABLE ? "opacity-60" : ""
          }`}
          accessibilityLabel={isLivePlaying ? "Pause live" : "Play live"}
        >
          {isLiveLoading ? (
            <ActivityIndicator size="small" color="#17130b" />
          ) : (
            <MaterialIcons
              name={isLivePlaying ? "pause" : "play-arrow"}
              size={40}
              color="#17130b"
            />
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}
