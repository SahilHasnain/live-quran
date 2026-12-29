import { useTrackPlayer } from "@/contexts/TrackPlayerContext";
import { MaterialIcons } from "@expo/vector-icons";
import TrackPlayer, {
  useProgress,
} from "@weights-ai/react-native-track-player";
import { Image } from "expo-image";
import React from "react";
import { Modal, Text, TouchableOpacity, View } from "react-native";

interface FullPlayerModalProps {
  visible: boolean;
  onClose: () => void;
}

export function FullPlayerModal({ visible, onClose }: FullPlayerModalProps) {
  const { currentTrack, isBrowsePlaying, pauseBrowse, play } = useTrackPlayer();
  const progress = useProgress(250);

  if (!currentTrack) {
    return null;
  }

  const thumbnailSource = currentTrack.thumbnail
    ? { uri: currentTrack.thumbnail }
    : require("@/assets/images/quran-bg-v3.png");
  const duration =
    progress.duration > 0 ? progress.duration : currentTrack.duration;
  const position = Number.isFinite(progress.position)
    ? Math.min(Math.max(progress.position, 0), duration)
    : 0;

  const handleSeekBy = (seconds: number) => {
    const nextPosition = Math.min(Math.max(position + seconds, 0), duration);
    void TrackPlayer.seekTo(nextPosition);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View className="flex-1 items-center justify-center bg-black/70 px-8">
        <View className="w-full max-w-[960px] overflow-hidden rounded-[36px] border border-black/10 bg-white">
          <View className="flex-row">
            <View className="flex-1 border-r border-black/10 p-8">
              <Text
                className="text-3xl font-bold text-[#17130b]"
                numberOfLines={2}
                ellipsizeMode="tail"
              >
                {currentTrack.title}
              </Text>

              <View className="mt-8 flex-row items-center gap-4">
                <TouchableOpacity
                  onPress={() => handleSeekBy(-10)}
                  className="h-12 w-12 items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel="Seek back 10 seconds"
                >
                  <MaterialIcons name="replay-10" size={28} color="#17130b" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    void (isBrowsePlaying ? pauseBrowse() : play());
                  }}
                  className="h-14 w-14 items-center justify-center rounded-full bg-gold-500"
                  accessibilityRole="button"
                  accessibilityLabel={
                    isBrowsePlaying ? "Pause track" : "Play track"
                  }
                >
                  <MaterialIcons
                    name={isBrowsePlaying ? "pause" : "play-arrow"}
                    size={30}
                    color="#17130b"
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleSeekBy(30)}
                  className="h-12 w-12 items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel="Seek forward 30 seconds"
                >
                  <MaterialIcons name="forward-30" size={28} color="#17130b" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={onClose}
                  className="rounded-full border border-black/10 bg-white px-5 py-3"
                >
                  <Text className="text-sm font-medium text-[#665f52]">
                    Close
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View className="w-[420px] bg-[#f4efe4] p-8">
              <Image
                source={thumbnailSource}
                style={{ width: "100%", height: 236, borderRadius: 28 }}
                contentFit="cover"
                transition={200}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}
