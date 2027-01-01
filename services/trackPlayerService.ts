/**
 * Track Player Service
 * Handles playback events for react-native-track-player
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import TrackPlayer, {
  Event,
  State,
} from "@weights-ai/react-native-track-player";
import {
  LIVE_STREAM_TRACK_ID,
  reconnectLiveStream,
} from "@/services/liveStream";
import {
  NOTIFICATION_SEEK_BACKWARD_SECONDS,
  NOTIFICATION_SEEK_FORWARD_SECONDS,
} from "@/services/playerOptions";

export async function PlaybackService() {
  TrackPlayer.addEventListener(Event.RemotePlay, async () => {
    const activeTrack = await TrackPlayer.getActiveTrack();
    if (activeTrack?.id === LIVE_STREAM_TRACK_ID) {
      await reconnectLiveStream();
      return;
    }
    try {
      const playbackState = await TrackPlayer.getPlaybackState();
      if (playbackState.state === State.Ended && activeTrack?.url) {
        // Reload from 0 so notification Play replays ended tracks cleanly.
        await TrackPlayer.reset();
        await TrackPlayer.add({
          id: activeTrack.id,
          url: activeTrack.url,
          title: activeTrack.title ?? "",
          artist: activeTrack.artist,
          artwork: activeTrack.artwork,
          duration: activeTrack.duration ?? 0,
        });
        void AsyncStorage.setItem(
          `@audio_progress_${activeTrack.id}`,
          JSON.stringify({
            position: 0,
            duration: activeTrack.duration ?? 0,
            completed: false,
          }),
        );
      }
    } catch (error) {
      console.error("[TrackPlayer] RemotePlay replay check failed:", error);
    }
    await TrackPlayer.play();
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    TrackPlayer.pause();
  });

  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    TrackPlayer.stop();
  });

  TrackPlayer.addEventListener(Event.RemoteNext, () => {
    // Handle next track if needed
  });

  TrackPlayer.addEventListener(Event.RemotePrevious, () => {
    // Handle previous track if needed
  });

  TrackPlayer.addEventListener(Event.RemoteJumpForward, async (event) => {
    await TrackPlayer.seekBy(
      event.interval || NOTIFICATION_SEEK_FORWARD_SECONDS,
    );
  });

  TrackPlayer.addEventListener(Event.RemoteJumpBackward, async (event) => {
    await TrackPlayer.seekBy(
      -(event.interval || NOTIFICATION_SEEK_BACKWARD_SECONDS),
    );
  });

  // Keep these listeners observational only so playback never starts
  // unless a user explicitly presses play.
  TrackPlayer.addEventListener(Event.PlaybackTrackChanged, () => {
    console.log("[TrackPlayer] Track changed in playlist");
  });

  TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () => {
    console.log("[TrackPlayer] Queue ended");
  });

  TrackPlayer.addEventListener(Event.PlaybackError, (error) => {
    console.error("[TrackPlayer] Playback error:", error);
  });
}
