/**
 * Track Player Context
 * Uses react-native-track-player for reliable background audio streaming
 * Supports multiple modes: Tafseer, Tilawat, and Translation (all live streaming)
 */

import {
  getAudioFallbackUrl,
  getAudioFileUrl,
  isGithubAssetUrl,
} from "@/services/appwrite";
import { historyManager } from "@/services/historyManager";
import { updateNotificationCapabilities } from "@/services/playerOptions";
import {
  getPersistedLiveMode,
  LIVE_MODE_KEY,
  LIVE_STREAM_TRACK_ID,
  loadLiveStreamTrack,
  reconnectLiveStream,
  type QuranMode,
} from "@/services/liveStream";
import AsyncStorage from "@react-native-async-storage/async-storage";
import TrackPlayer, {
  Capability,
  Event,
  State,
  usePlaybackState,
  useProgress,
} from "@weights-ai/react-native-track-player";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Alert, Platform, ToastAndroid } from "react-native";

const NEAR_END_THRESHOLD_SECONDS = 10;

function isAlreadyInitializedError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.includes("already been initialized via setupPlayer")
  );
}

interface TilawatTrack {
  id: string;
  title: string;
  duration: number;
  fileId: string;
  thumbnail: string | null;
  youtubeId: string;
  uploader: string | null;
}

interface TrackPlayerContextType {
  // Live stream state
  isLivePlaying: boolean;
  isLiveBuffering: boolean;
  isLiveLoading: boolean;
  liveError: Error | null;
  currentMode: QuranMode;

  // On-demand track state
  isBrowsePlaying: boolean;
  isBrowseBuffering: boolean;
  isBrowseLoading: boolean;
  browseError: Error | null;
  currentTrack: TilawatTrack | null;

  // Live stream controls
  playLive: () => Promise<void>;
  pauseLive: () => Promise<void>;
  stopLive: () => Promise<void>;
  switchMode: (mode: QuranMode) => Promise<void>;

  // Browse track controls
  playTrack: (track: TilawatTrack, mode?: QuranMode) => Promise<void>;
  pauseBrowse: () => Promise<void>;
  stopBrowse: () => Promise<void>;
  isBrowseEnded: boolean;
  isAutoplay: boolean;
  setIsAutoplay: (value: boolean) => void;
  browseProgressPercent: number;

  // Sleep timer
  sleepTimerMinutes: number | null;
  sleepTimerRemaining: number | null;
  setSleepTimer: (minutes: number | null) => void;
  cancelSleepTimer: () => void;

  // Legacy compatibility (will be removed)
  isPlaying: boolean;
  isBuffering: boolean;
  isLoading: boolean;
  error: Error | null;
  play: () => Promise<void>;
  pause: () => Promise<void>;
  stop: () => Promise<void>;
}

const TrackPlayerContext = createContext<TrackPlayerContextType | undefined>(
  undefined,
);

export const TrackPlayerProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  // Live stream state
  const [isLiveLoading, setIsLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<Error | null>(null);
  const [currentMode, setCurrentMode] = useState<QuranMode>("tilawat");
  const [liveModePersisted, setLiveModePersisted] = useState(false);

  // Browse track state
  const [isBrowseLoading, setIsBrowseLoading] = useState(false);
  const [browseError, setBrowseError] = useState<Error | null>(null);
  const [currentTrack, setCurrentTrack] = useState<TilawatTrack | null>(null);
  const [isAutoplay, setIsAutoplay] = useState(false);
  const setupPromiseRef = useRef<Promise<void> | null>(null);

  // Sleep timer state
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number | null>(
    null,
  );
  const [sleepTimerRemaining, setSleepTimerRemaining] = useState<number | null>(
    null,
  );
  const sleepTimerRef = useRef<NodeJS.Timeout | null>(null);
  const sleepTimerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const sleepTimerEndTimeRef = useRef<number | null>(null);
  const sleepTimerPausedAtRef = useRef<number | null>(null);

  const playbackState = usePlaybackState();

  // Determine which player is active based on current track
  const isLiveActive = currentTrack === null;
  const isBrowseActive = currentTrack !== null;

  const isLivePlaying = isLiveActive && playbackState.state === State.Playing;
  const isLiveBuffering =
    isLiveActive && playbackState.state === State.Buffering;
  const isBrowsePlaying =
    isBrowseActive && playbackState.state === State.Playing;
  const isBrowseBuffering =
    isBrowseActive && playbackState.state === State.Buffering;
  const isBrowseEnded = isBrowseActive && playbackState.state === State.Ended;

  // Progress tracking for browse tracks
  const browseProgress = useProgress(1000);
  const lastSavedPositionRef = useRef(0);
  const trackModesRef = useRef<Record<string, QuranMode>>({});
  const progressPositionRef = useRef(0);
  const progressDurationRef = useRef(0);
  const playbackStateRef = useRef(playbackState.state);

  useEffect(() => {
    progressPositionRef.current = browseProgress.position;
    progressDurationRef.current = browseProgress.duration;
    playbackStateRef.current = playbackState.state;
  }, [browseProgress.position, browseProgress.duration, playbackState.state]);

  // Save browse position on pause/stop/end. When paused or ended with <= 10s
  // remaining, mark the audio as done so the next play starts from 0.
  const saveBrowseProgressSnapshot = useCallback(
    (trackId: string, fallbackDuration: number, forceDone = false) => {
      const pos = progressPositionRef.current;
      const d =
        progressDurationRef.current > 0
          ? progressDurationRef.current
          : fallbackDuration;

      if (!Number.isFinite(pos) || d <= 0) return;
      if (!forceDone && pos <= 0) return;

      const remainingSeconds = d - pos;
      const isDone =
        forceDone || remainingSeconds <= NEAR_END_THRESHOLD_SECONDS;

      void AsyncStorage.setItem(
        `@audio_progress_${trackId}`,
        JSON.stringify({
          position: isDone ? d : Math.min(Math.max(pos, 0), d),
          duration: d,
          completed: isDone,
          mode: trackModesRef.current[trackId],
        }),
      ).catch((err) => {
        console.warn("[TrackPlayer] Failed to save browse progress:", err);
      });
    },
    [],
  );

  // Catch pause/end from any source (buttons, notification, headphones, end of track).
  useEffect(() => {
    if (!currentTrack) return;
    if (
      playbackState.state !== State.Paused &&
      playbackState.state !== State.Ended
    ) {
      return;
    }

    saveBrowseProgressSnapshot(
      currentTrack.id,
      currentTrack.duration,
      playbackState.state === State.Ended,
    );
  }, [playbackState.state, currentTrack, saveBrowseProgressSnapshot]);

  const browseProgressPercent = (() => {
    if (!isBrowseActive || browseProgress.position <= 0) return 0;
    const d =
      browseProgress.duration > 0
        ? browseProgress.duration
        : (currentTrack?.duration ?? 0);
    return d > 0 ? Math.min((browseProgress.position / d) * 100, 100) : 0;
  })();

  // Persist progress to AsyncStorage every ~5 seconds while playing
  useEffect(() => {
    if (!isBrowsePlaying || !currentTrack || browseProgress.position <= 0)
      return;
    if (browseProgress.position - lastSavedPositionRef.current < 5) return;
    lastSavedPositionRef.current = browseProgress.position;
    const d =
      browseProgress.duration > 0
        ? browseProgress.duration
        : currentTrack.duration;
    if (d <= 0) return;
    AsyncStorage.setItem(
      `@audio_progress_${currentTrack.id}`,
      JSON.stringify({
        position: browseProgress.position,
        duration: d,
        completed: false,
        mode: trackModesRef.current[currentTrack.id],
      }),
    );
  }, [
    browseProgress.position,
    browseProgress.duration,
    isBrowsePlaying,
    currentTrack,
  ]);

  // Legacy compatibility
  const isPlaying = playbackState.state === State.Playing;
  const isBuffering = playbackState.state === State.Buffering;
  const isLoading = isLiveLoading || isBrowseLoading;
  const error = liveError || browseError;

  // Get audio file URL from Appwrite (for on-demand playback)
  const getAudioUrl = useCallback((fileId: string, mode: QuranMode) => {
    return getAudioFileUrl(fileId, mode);
  }, []);

  // Load persisted live mode
  useEffect(() => {
    getPersistedLiveMode().then((saved) => {
      setCurrentMode(saved);
      setLiveModePersisted(true);
    });

    historyManager.initialize();
  }, []);

  const currentTrackRef = useRef<TilawatTrack | null>(null);
  const lastPlaybackErrorNoticeRef = useRef(0);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  const notifyBrowsePlaybackError = useCallback(() => {
    const now = Date.now();
    // Avoid duplicate messages when both fallback and player emit errors.
    if (now - lastPlaybackErrorNoticeRef.current < 4000) {
      return;
    }
    lastPlaybackErrorNoticeRef.current = now;

    const message =
      "Sorry, audio couldn't be played. Please check your internet connection.";
    if (Platform.OS === "android") {
      ToastAndroid.show(message, ToastAndroid.LONG);
    } else {
      Alert.alert("Audio couldn't be played", message, [{ text: "OK" }]);
    }
  }, []);

  // TrackPlayer.play() resolves before ExoPlayer finishes loading the stream,
  // so async streaming failures arrive via Event.PlaybackError.
  useEffect(() => {
    const subscription = TrackPlayer.addEventListener(
      Event.PlaybackError,
      (event) => {
        void TrackPlayer.getActiveTrack()
          .then((activeTrack) => {
            const isBrowseTrack =
              activeTrack != null
                ? activeTrack.id !== LIVE_STREAM_TRACK_ID
                : currentTrackRef.current != null;
            if (!isBrowseTrack) return;

            setBrowseError(
              new Error(event?.message || "Audio playback failed."),
            );
            notifyBrowsePlaybackError();
          })
          .catch(() => {
            // Ignore lookup failures here; foreground playTrack handles its own errors.
          });
      },
    );

    return () => {
      subscription.remove();
    };
  }, [notifyBrowsePlaybackError]);

  const ensurePlayerReady = useCallback(async () => {
    if (setupPromiseRef.current) {
      await setupPromiseRef.current;
      return;
    }

    setupPromiseRef.current = (async () => {
      try {
        await TrackPlayer.setupPlayer({
          waitForBuffer: true,
          // Keep 60s behind playhead for smooth backward seeking (Android).
          backBuffer: 60,
        });
      } catch (err) {
        if (!isAlreadyInitializedError(err)) {
          throw err;
        }
      }

      await TrackPlayer.updateOptions({
        capabilities: [Capability.Play, Capability.Pause],
        compactCapabilities: [Capability.Play, Capability.Pause],
        notificationCapabilities: [Capability.Play, Capability.Pause],
        // TrackPlayer resolves icon.uri directly via Android drawable resource
        // lookup, so point it at R.drawable.ic_status_bar (same icon as the status bar).
        ...(Platform.OS === "android"
          ? { icon: { uri: "ic_status_bar" } as unknown as number }
          : {}),
      });

      console.log("[TrackPlayer] Setup complete");
    })();

    try {
      await setupPromiseRef.current;
    } catch (err) {
      setupPromiseRef.current = null;
      throw err;
    }
  }, []);

  // Setup TrackPlayer — wait until persisted mode is loaded
  useEffect(() => {
    if (!liveModePersisted) return;
    const setup = async () => {
      try {
        await ensurePlayerReady();
        // Add the initial stream without auto-playing
        await loadLiveStreamTrack(currentMode);
      } catch (err) {
        console.error("[TrackPlayer] Setup error:", err);
        setLiveError(err as Error);
      }
    };

    setup();

    return () => {
      // Keep player initialization sticky for the app lifetime.
    };
  }, [ensurePlayerReady, liveModePersisted]);

  const playLive = useCallback(async () => {
    try {
      setLiveError(null);
      await ensurePlayerReady();

      // If browse track is playing, stop it and switch to live
      if (currentTrack) {
        setCurrentTrack(null);
      }

      await reconnectLiveStream(currentMode);
      resumeSleepTimer(); // Resume the sleep timer when live streaming plays
      console.log("[TrackPlayer] Live play called");
    } catch (err) {
      console.error("[TrackPlayer] Live play error:", err);
      setLiveError(err as Error);
    }
  }, [currentTrack, currentMode, ensurePlayerReady, resumeSleepTimer]);

  const pauseLive = useCallback(async () => {
    if (currentTrack) return; // Only pause if live is active

    try {
      await TrackPlayer.pause();
      pauseSleepTimer(); // Pause the sleep timer when live streaming pauses
      console.log("[TrackPlayer] Live pause called");
    } catch (err) {
      console.error("[TrackPlayer] Live pause error:", err);
      setLiveError(err as Error);
    }
  }, [currentTrack, pauseSleepTimer]);

  const stopLive = useCallback(async () => {
    if (currentTrack) return; // Only stop if live is active

    try {
      await TrackPlayer.stop();
      console.log("[TrackPlayer] Live stop called");
    } catch (err) {
      console.error("[TrackPlayer] Live stop error:", err);
    }
  }, [currentTrack]);

  const pauseBrowse = useCallback(async () => {
    if (!currentTrack) return; // Only pause if browse is active

    try {
      await TrackPlayer.pause();
      saveBrowseProgressSnapshot(currentTrack.id, currentTrack.duration);
      console.log("[TrackPlayer] Browse pause called");
    } catch (err) {
      console.error("[TrackPlayer] Browse pause error:", err);
      setBrowseError(err as Error);
    }
  }, [currentTrack, saveBrowseProgressSnapshot]);

  const stopBrowse = useCallback(async () => {
    if (!currentTrack) return; // Only stop if browse is active

    try {
      // Save before stop resets player position to 0.
      saveBrowseProgressSnapshot(currentTrack.id, currentTrack.duration);
      await TrackPlayer.stop();
      setCurrentTrack(null);
      console.log("[TrackPlayer] Browse stop called");
    } catch (err) {
      console.error("[TrackPlayer] Browse stop error:", err);
    }
  }, [currentTrack, saveBrowseProgressSnapshot]);

  // Legacy methods for backward compatibility
  const play = useCallback(async () => {
    if (currentTrack) {
      // Browse is active, play browse track
      try {
        setBrowseError(null);
        await ensurePlayerReady();

        const d =
          progressDurationRef.current > 0
            ? progressDurationRef.current
            : currentTrack.duration;
        const currentPos = progressPositionRef.current;
        let restartFromZero = playbackStateRef.current === State.Ended;

        try {
          const savedRaw = await AsyncStorage.getItem(
            `@audio_progress_${currentTrack.id}`,
          );
          if (savedRaw) {
            const saved = JSON.parse(savedRaw) as { completed?: boolean };
            const stillNearEnd =
              d <= 0 || d - currentPos <= NEAR_END_THRESHOLD_SECONDS;
            if (saved.completed && stillNearEnd) restartFromZero = true;
          }
        } catch {
          // Ignore progress read errors and continue playing.
        }

        if (restartFromZero) {
          // seekTo(0) + play() on an ended kotlin-audio player can stay stuck in
          // State.Ended. Reload the active source fresh so it replays from 0.
          const activeTrack = await TrackPlayer.getActiveTrack();
          if (activeTrack?.url) {
            await TrackPlayer.reset();
            await TrackPlayer.add({
              id: currentTrack.id,
              url: activeTrack.url,
              title: currentTrack.title,
              artist: activeTrack.artist,
              artwork:
                currentTrack.thumbnail ||
                activeTrack.artwork ||
                require("../assets/images/icon.png"),
              duration:
                currentTrack.duration > 0
                  ? currentTrack.duration
                  : (activeTrack.duration ?? 0),
            });
          } else {
            await TrackPlayer.seekTo(0);
          }

          lastSavedPositionRef.current = 0;
          progressPositionRef.current = 0;
          if (d > 0) {
            void AsyncStorage.setItem(
              `@audio_progress_${currentTrack.id}`,
              JSON.stringify({
                position: 0,
                duration: d,
                completed: false,
                mode: trackModesRef.current[currentTrack.id],
              }),
            );
          }
        } else if (d > 0 && currentPos > 0) {
          void AsyncStorage.setItem(
            `@audio_progress_${currentTrack.id}`,
            JSON.stringify({
              position: Math.min(currentPos, d),
              duration: d,
              completed: false,
              mode: trackModesRef.current[currentTrack.id],
            }),
          );
        }

        await TrackPlayer.play();
      } catch (err) {
        setBrowseError(err as Error);
        notifyBrowsePlaybackError();
      }
    } else {
      // Live is active, play live stream
      await playLive();
    }
  }, [currentTrack, ensurePlayerReady, playLive, notifyBrowsePlaybackError]);

  const pause = useCallback(async () => {
    try {
      await TrackPlayer.pause();
      console.log("[TrackPlayer] Pause called");
    } catch (err) {
      console.error("[TrackPlayer] Pause error:", err);
      if (currentTrack) {
        setBrowseError(err as Error);
      } else {
        setLiveError(err as Error);
      }
    }
  }, [currentTrack]);

  const stop = useCallback(async () => {
    try {
      await TrackPlayer.stop();
      if (currentTrack) {
        setCurrentTrack(null);
      }
      console.log("[TrackPlayer] Stop called");
    } catch (err) {
      console.error("[TrackPlayer] Stop error:", err);
    }
  }, [currentTrack]);

  const switchMode = useCallback(
    async (mode: QuranMode) => {
      if (mode === currentMode) return;

      try {
        setIsLiveLoading(true);
        setLiveError(null);
        const startTime = Date.now();
        await ensurePlayerReady();

        // Stop current playback
        // Clear on-demand track if any
        setCurrentTrack(null);

        // Update mode
        setCurrentMode(mode);
        await AsyncStorage.setItem(LIVE_MODE_KEY, mode);
        await reconnectLiveStream(mode);

        // Ensure minimum loading duration for smooth UX
        const elapsed = Date.now() - startTime;
        const minDuration = 800;
        if (elapsed < minDuration) {
          await new Promise((resolve) =>
            setTimeout(resolve, minDuration - elapsed),
          );
        }

        console.log(`[TrackPlayer] Switched to ${mode} mode`);
        setIsLiveLoading(false);
      } catch (err) {
        console.error("[TrackPlayer] Mode switch error:", err);
        setLiveError(err as Error);
        setIsLiveLoading(false);
      }
    },
    [currentMode, ensurePlayerReady],
  );

  // Sleep timer functions
  const setSleepTimer = useCallback(
    (minutes: number | null) => {
      // Clear existing timer
      if (sleepTimerRef.current) {
        clearTimeout(sleepTimerRef.current);
        sleepTimerRef.current = null;
      }
      if (sleepTimerIntervalRef.current) {
        clearInterval(sleepTimerIntervalRef.current);
        sleepTimerIntervalRef.current = null;
      }

      if (minutes === null || minutes <= 0) {
        setSleepTimerMinutes(null);
        setSleepTimerRemaining(null);
        sleepTimerEndTimeRef.current = null;
        sleepTimerPausedAtRef.current = null;
        return;
      }

      const endTime = Date.now() + minutes * 60 * 1000;
      sleepTimerEndTimeRef.current = endTime;
      sleepTimerPausedAtRef.current = null;
      setSleepTimerMinutes(minutes);
      setSleepTimerRemaining(minutes * 60);

      // Auto-start playback if paused (only for live mode)
      if (!isLivePlaying && currentTrack === null) {
        console.log(
          "[TrackPlayer] Sleep timer set while paused - auto-starting live playback",
        );
        playLive();
      }

      // Update remaining time every second
      sleepTimerIntervalRef.current = setInterval(() => {
        if (sleepTimerPausedAtRef.current !== null) {
          // Timer is paused, don't update
          return;
        }

        const remaining = Math.max(
          0,
          Math.ceil((sleepTimerEndTimeRef.current! - Date.now()) / 1000),
        );
        setSleepTimerRemaining(remaining);

        if (remaining <= 0) {
          if (sleepTimerIntervalRef.current) {
            clearInterval(sleepTimerIntervalRef.current);
            sleepTimerIntervalRef.current = null;
          }
        }
      }, 1000);

      // Set timeout to pause playback and show alert
      sleepTimerRef.current = setTimeout(
        async () => {
          console.log("[TrackPlayer] Sleep timer expired, pausing playback");
          try {
            // Only pause if still in live mode (no on-demand track playing)
            if (currentTrack !== null) {
              console.log(
                "[TrackPlayer] Sleep timer skipped - on-demand track is playing",
              );
              setSleepTimerMinutes(null);
              setSleepTimerRemaining(null);
              sleepTimerEndTimeRef.current = null;
              sleepTimerPausedAtRef.current = null;
              if (sleepTimerIntervalRef.current) {
                clearInterval(sleepTimerIntervalRef.current);
                sleepTimerIntervalRef.current = null;
              }
              return;
            }

            await TrackPlayer.pause();
            setSleepTimerMinutes(null);
            setSleepTimerRemaining(null);
            sleepTimerEndTimeRef.current = null;
            sleepTimerPausedAtRef.current = null;
            if (sleepTimerIntervalRef.current) {
              clearInterval(sleepTimerIntervalRef.current);
              sleepTimerIntervalRef.current = null;
            }

            // Show alert to continue playback
            Alert.alert(
              "Sleep Timer Ended",
              "Would you like to continue listening?",
              [
                {
                  text: "Stop",
                  style: "cancel",
                  onPress: () => {
                    console.log("[TrackPlayer] User chose to stop playback");
                  },
                },
                {
                  text: "Continue",
                  onPress: async () => {
                    console.log(
                      "[TrackPlayer] User chose to continue playback",
                    );
                    try {
                      await TrackPlayer.play();
                    } catch (err) {
                      console.error(
                        "[TrackPlayer] Error resuming playback:",
                        err,
                      );
                    }
                  },
                },
              ],
              { cancelable: false },
            );
          } catch (err) {
            console.error("[TrackPlayer] Sleep timer pause error:", err);
          }
        },
        minutes * 60 * 1000,
      );

      console.log(`[TrackPlayer] Sleep timer set for ${minutes} minutes`);
    },
    [currentTrack, isLivePlaying, playLive],
  );

  const pauseSleepTimer = useCallback(() => {
    if (
      sleepTimerEndTimeRef.current === null ||
      sleepTimerPausedAtRef.current !== null
    ) {
      return; // No timer active or already paused
    }

    // Store remaining time when paused
    const remaining = Math.max(0, sleepTimerEndTimeRef.current - Date.now());
    sleepTimerPausedAtRef.current = remaining;

    // Clear the timeout
    if (sleepTimerRef.current) {
      clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }

    console.log(
      `[TrackPlayer] Sleep timer paused with ${Math.ceil(remaining / 1000)}s remaining`,
    );
  }, []);

  const resumeSleepTimer = useCallback(() => {
    if (sleepTimerPausedAtRef.current === null) {
      return; // Timer not paused
    }

    const remainingMs = sleepTimerPausedAtRef.current;
    const newEndTime = Date.now() + remainingMs;
    sleepTimerEndTimeRef.current = newEndTime;
    sleepTimerPausedAtRef.current = null;

    // Set new timeout with remaining time
    sleepTimerRef.current = setTimeout(async () => {
      console.log("[TrackPlayer] Sleep timer expired, pausing playback");
      try {
        // Only pause if still in live mode
        if (currentTrack !== null) {
          console.log(
            "[TrackPlayer] Sleep timer skipped - on-demand track is playing",
          );
          setSleepTimerMinutes(null);
          setSleepTimerRemaining(null);
          sleepTimerEndTimeRef.current = null;
          sleepTimerPausedAtRef.current = null;
          if (sleepTimerIntervalRef.current) {
            clearInterval(sleepTimerIntervalRef.current);
            sleepTimerIntervalRef.current = null;
          }
          return;
        }

        await TrackPlayer.pause();
        setSleepTimerMinutes(null);
        setSleepTimerRemaining(null);
        sleepTimerEndTimeRef.current = null;
        sleepTimerPausedAtRef.current = null;
        if (sleepTimerIntervalRef.current) {
          clearInterval(sleepTimerIntervalRef.current);
          sleepTimerIntervalRef.current = null;
        }

        // Show alert to continue playback
        Alert.alert(
          "Sleep Timer Ended",
          "Would you like to continue listening?",
          [
            {
              text: "Stop",
              style: "cancel",
              onPress: () => {
                console.log("[TrackPlayer] User chose to stop playback");
              },
            },
            {
              text: "Continue",
              onPress: async () => {
                console.log("[TrackPlayer] User chose to continue playback");
                try {
                  await TrackPlayer.play();
                } catch (err) {
                  console.error("[TrackPlayer] Error resuming playback:", err);
                }
              },
            },
          ],
          { cancelable: false },
        );
      } catch (err) {
        console.error("[TrackPlayer] Sleep timer pause error:", err);
      }
    }, remainingMs);

    console.log(
      `[TrackPlayer] Sleep timer resumed with ${Math.ceil(remainingMs / 1000)}s remaining`,
    );
  }, [currentTrack]);

  const cancelSleepTimer = useCallback(() => {
    if (sleepTimerRef.current) {
      clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
    if (sleepTimerIntervalRef.current) {
      clearInterval(sleepTimerIntervalRef.current);
      sleepTimerIntervalRef.current = null;
    }
    setSleepTimerMinutes(null);
    setSleepTimerRemaining(null);
    sleepTimerEndTimeRef.current = null;
    sleepTimerPausedAtRef.current = null;
    console.log("[TrackPlayer] Sleep timer cancelled");
  }, []);

  // Cleanup sleep timer on unmount
  useEffect(() => {
    return () => {
      if (sleepTimerRef.current) {
        clearTimeout(sleepTimerRef.current);
      }
      if (sleepTimerIntervalRef.current) {
        clearInterval(sleepTimerIntervalRef.current);
      }
    };
  }, []);

  // Monitor playback state changes to pause/resume sleep timer
  useEffect(() => {
    if (currentTrack !== null) {
      // On-demand track is playing, don't manage sleep timer
      return;
    }

    // Only manage sleep timer for live streaming
    if (playbackState.state === State.Playing) {
      resumeSleepTimer();
    } else if (playbackState.state === State.Paused) {
      pauseSleepTimer();
    }
  }, [playbackState.state, currentTrack, pauseSleepTimer, resumeSleepTimer]);

  // Play a specific track on demand (from audio list)
  const playTrack = useCallback(
    async (track: TilawatTrack, mode: QuranMode = currentMode) => {
      try {
        setIsBrowseLoading(true);
        setBrowseError(null);
        await ensurePlayerReady();

        // Cancel sleep timer when switching to on-demand playback
        if (sleepTimerRef.current) {
          clearTimeout(sleepTimerRef.current);
          sleepTimerRef.current = null;
        }
        if (sleepTimerIntervalRef.current) {
          clearInterval(sleepTimerIntervalRef.current);
          sleepTimerIntervalRef.current = null;
        }
        setSleepTimerMinutes(null);
        setSleepTimerRemaining(null);
        sleepTimerEndTimeRef.current = null;
        sleepTimerPausedAtRef.current = null;
        console.log(
          "[TrackPlayer] Sleep timer cancelled - switching to on-demand playback",
        );

        // Keep context mode aligned with selected browse/download mode.
        setCurrentMode(mode);
        trackModesRef.current[track.id] = mode;

        const isLocalFile = track.fileId.startsWith("file://");
        const primaryUrl = isLocalFile
          ? track.fileId
          : getAudioUrl(track.fileId, mode);
        const fallbackUrl = isLocalFile
          ? null
          : getAudioFallbackUrl(track.youtubeId, mode);

        const loadTrack = async (audioUrl: string, sourceFileId: string) => {
          // Save outgoing track position before resetting the player.
          const previousTrack = currentTrackRef.current;
          if (previousTrack && previousTrack.id !== track.id) {
            saveBrowseProgressSnapshot(
              previousTrack.id,
              previousTrack.duration,
            );
          }

          await TrackPlayer.reset();

          await TrackPlayer.add({
            id: track.id,
            url: audioUrl,
            title: track.title,
            artwork: track.thumbnail || require("../assets/images/icon.png"),
            duration: track.duration,
          });
          await updateNotificationCapabilities(false);

          let resumePosition = 0;
          try {
            const savedProgressRaw = await AsyncStorage.getItem(
              `@audio_progress_${track.id}`,
            );

            if (savedProgressRaw) {
              const savedProgress = JSON.parse(savedProgressRaw) as {
                position?: number;
                duration?: number;
                completed?: boolean;
              };

              const savedPosition =
                typeof savedProgress.position === "number"
                  ? savedProgress.position
                  : 0;
              const savedDuration =
                typeof savedProgress.duration === "number"
                  ? savedProgress.duration
                  : 0;
              const effectiveDuration =
                track.duration > 0 ? track.duration : savedDuration;
              const remainingSeconds = effectiveDuration - savedPosition;
              const isDone =
                savedProgress.completed === true ||
                (savedPosition > 0 &&
                  remainingSeconds <= NEAR_END_THRESHOLD_SECONDS);

              if (isDone) {
                // Audio was marked done: open from 0 next time.
                resumePosition = 0;
                if (effectiveDuration > 0) {
                  void AsyncStorage.setItem(
                    `@audio_progress_${track.id}`,
                    JSON.stringify({
                      position: 0,
                      duration: effectiveDuration,
                      completed: false,
                      mode,
                    }),
                  );
                }
              } else if (savedPosition > 0) {
                // Keep seek position inside the valid media range.
                resumePosition =
                  effectiveDuration > 0
                    ? Math.min(
                        savedPosition,
                        Math.max(effectiveDuration - 1, 0),
                      )
                    : savedPosition;
              }
            }
          } catch (progressErr) {
            console.warn(
              "[TrackPlayer] Failed to read saved progress:",
              progressErr,
            );
          }

          await TrackPlayer.seekTo(resumePosition);
          lastSavedPositionRef.current = resumePosition;
          progressPositionRef.current = resumePosition;
          setCurrentTrack(track);

          await historyManager.addEntry({
            id: track.id,
            title: track.title,
            duration: track.duration,
            fileId: sourceFileId,
            thumbnail: track.thumbnail,
            mode,
            youtubeId: track.youtubeId,
            source: isLocalFile ? "downloads" : "browse",
          });

          await TrackPlayer.play();
        };

        try {
          await loadTrack(primaryUrl, track.fileId);
        } catch (primaryError) {
          if (
            !fallbackUrl ||
            primaryUrl === fallbackUrl ||
            isGithubAssetUrl(primaryUrl)
          ) {
            throw primaryError;
          }
          console.warn(
            "[TrackPlayer] Appwrite audio unavailable, retrying with GitHub fallback:",
            primaryError,
          );
          await loadTrack(fallbackUrl, fallbackUrl);
        }
        setIsBrowseLoading(false);
      } catch (err) {
        console.error("[TrackPlayer] playTrack error:", err);
        setBrowseError(err as Error);
        setIsBrowseLoading(false);
        notifyBrowsePlaybackError();
      }
    },
    [
      currentMode,
      ensurePlayerReady,
      getAudioUrl,
      notifyBrowsePlaybackError,
      saveBrowseProgressSnapshot,
    ],
  );

  const value: TrackPlayerContextType = {
    // Live stream state
    isLivePlaying,
    isLiveBuffering,
    isLiveLoading,
    liveError,
    currentMode,

    // Browse track state
    isBrowsePlaying,
    isBrowseBuffering,
    isBrowseLoading,
    browseError,
    currentTrack,

    // Live stream controls
    playLive,
    pauseLive,
    stopLive,
    switchMode,

    // Browse track controls
    playTrack,
    pauseBrowse,
    stopBrowse,
    isBrowseEnded,
    isAutoplay,
    setIsAutoplay,
    browseProgressPercent,

    // Sleep timer
    sleepTimerMinutes,
    sleepTimerRemaining,
    setSleepTimer,
    cancelSleepTimer,

    // Legacy compatibility
    isPlaying,
    isBuffering,
    isLoading,
    error,
    play,
    pause,
    stop,
  };

  return (
    <TrackPlayerContext.Provider value={value}>
      {children}
    </TrackPlayerContext.Provider>
  );
};

export const useTrackPlayer = () => {
  const context = useContext(TrackPlayerContext);
  if (context === undefined) {
    throw new Error("useTrackPlayer must be used within TrackPlayerProvider");
  }
  return context;
};

export type { QuranMode } from "@/services/liveStream";
