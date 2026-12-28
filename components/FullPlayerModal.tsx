import { colors } from "@/constants/theme";
import { useTrackPlayer } from "@/contexts/TrackPlayerContext";
import { formatDuration } from "@/services/appwrite";
import { MaterialIcons } from "@expo/vector-icons";
import TrackPlayer, {
  useProgress,
} from "@weights-ai/react-native-track-player";
import { Image } from "expo-image";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  Text,
  TouchableOpacity,
  View,
  StyleSheet,
  type GestureResponderEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface FullPlayerModalProps {
  visible: boolean;
  onClose: () => void;
}

export function FullPlayerModal({ visible, onClose }: FullPlayerModalProps) {
  const insets = useSafeAreaInsets();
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
  } = useTrackPlayer();

  if (!currentTrack) {
    return null;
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
  const remainingSeconds = Math.max(safeDuration - safePosition, 0);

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

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View className="flex-1 bg-[#fcfaf5]">
        <Image
          source={require("@/assets/images/quran-bg-v3.png")}
          style={StyleSheet.absoluteFillObject}
          contentFit="cover"
        />
        <View className="flex-1" style={{ paddingTop: insets.top }}>
          <View
            className="absolute z-20 left-6"
            style={{ top: insets.top + 10 }}
          >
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

          <View className="flex-1 px-6 pb-8">
            <View className="items-center justify-end flex-1">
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
                  <View className="h-1 overflow-hidden rounded-full bg-white/80">
                    <View
                      className="h-1 rounded-full bg-amber-700"
                      style={{ width: `${progressPercent}%` }}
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

            <View
              className="items-center mt-8"
              style={{ paddingBottom: insets.bottom + 4 }}
            >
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
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}
