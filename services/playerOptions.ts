import TrackPlayer, { Capability } from "@weights-ai/react-native-track-player";
import { Platform } from "react-native";

export const NOTIFICATION_SEEK_BACKWARD_SECONDS = 10;
export const NOTIFICATION_SEEK_FORWARD_SECONDS = 30;

const notificationIcon =
  Platform.OS === "android"
    ? ({ uri: "ic_status_bar" } as unknown as number)
    : undefined;

export async function updateNotificationCapabilities(
  isLiveMode: boolean,
): Promise<void> {
  try {
    if (isLiveMode) {
      // Live radio streams are not seekable, so only show play/pause controls.
      await TrackPlayer.updateOptions({
        capabilities: [Capability.Play, Capability.Pause],
        notificationCapabilities: [Capability.Play, Capability.Pause],
        compactCapabilities: [Capability.Play, Capability.Pause],
        forwardJumpInterval: NOTIFICATION_SEEK_FORWARD_SECONDS,
        backwardJumpInterval: NOTIFICATION_SEEK_BACKWARD_SECONDS,
        icon: notificationIcon,
      });
      console.log("[TrackPlayer] Updated notification to live capabilities");
    } else {
      // Browse/downloaded audio: play/pause + seek backward/forward buttons.
      const seekCapabilities = [
        Capability.JumpBackward,
        Capability.Play,
        Capability.Pause,
        Capability.JumpForward,
      ];
      await TrackPlayer.updateOptions({
        capabilities: seekCapabilities,
        notificationCapabilities: seekCapabilities,
        compactCapabilities: seekCapabilities,
        forwardJumpInterval: NOTIFICATION_SEEK_FORWARD_SECONDS,
        backwardJumpInterval: NOTIFICATION_SEEK_BACKWARD_SECONDS,
        icon: notificationIcon,
      });
      console.log("[TrackPlayer] Updated notification with seek buttons");
    }
  } catch (error) {
    console.error(
      "[TrackPlayer] Failed to update notification capabilities:",
      error,
    );
  }
}
