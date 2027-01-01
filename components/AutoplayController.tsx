import { useTrackPlayer } from "@/contexts/TrackPlayerContext";
import { performConnectivityProbe } from "@/contexts/OfflineContext";
import {
  fetchAudios,
  type AudioMode,
  type QuranAudio,
} from "@/services/appwrite";
import {
  downloadManager,
  type DownloadedAudio,
} from "@/services/downloadManager";
import {
  playbackQueueOrigin,
  playbackTrackModes,
} from "@/services/playbackOrigin";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";

const BROWSE_PAGE_LIMIT = 100;
const PROBE_PRIMARY_TIMEOUT_MS = 3500;
const PROBE_FALLBACK_TIMEOUT_MS = 2500;
const VALID_MODES: AudioMode[] = ["tilawat", "translation", "tafseer"];

function isAudioMode(value: string | undefined): value is AudioMode {
  return !!value && VALID_MODES.includes(value as AudioMode);
}

type BrowseNextResult =
  | { kind: "next"; item: QuranAudio }
  | { kind: "end-of-list" }
  | { kind: "fallback" };

/**
 * Finds the next item after `currentId` in Browse's default non-shuffled list
 * (no search, no shuffle, exact Browse query order) for the audio's own mode.
 */
async function findNextInBrowseNonShuffled(
  mode: AudioMode,
  currentId: string,
): Promise<BrowseNextResult> {
  let offset = 0;
  let expectedTotal = Infinity;
  let currentWasLastOnPage = false;

  while (offset < expectedTotal) {
    const result = await fetchAudios(mode, BROWSE_PAGE_LIMIT, offset);
    const docs = result.documents;
    expectedTotal = result.total;

    if (docs.length === 0) {
      return currentWasLastOnPage
        ? { kind: "end-of-list" }
        : { kind: "fallback" };
    }

    if (currentWasLastOnPage) {
      return { kind: "next", item: docs[0] };
    }

    const currentIndex = docs.findIndex((doc) => doc.$id === currentId);
    if (currentIndex !== -1) {
      if (currentIndex + 1 < docs.length) {
        return { kind: "next", item: docs[currentIndex + 1] };
      }
      currentWasLastOnPage = true;
    }

    offset += docs.length;
    if (currentWasLastOnPage && offset >= expectedTotal) {
      return { kind: "end-of-list" };
    }
  }

  return currentWasLastOnPage ? { kind: "end-of-list" } : { kind: "fallback" };
}

/**
 * Offline fallback queue: downloaded audios of the same mode (non-shuffled
 * Downloads order), or all downloads if that mode has none saved locally.
 */
async function getNextDownloadForFallback(
  mode: AudioMode,
  currentId: string,
): Promise<DownloadedAudio | null> {
  if (Platform.OS !== "web") {
    await downloadManager.initialize();
  }

  const sameModeDownloads = downloadManager.getDownloadsByMode(mode);
  const pool =
    sameModeDownloads.length > 0
      ? sameModeDownloads
      : downloadManager.getAllDownloads();

  if (pool.length === 0) return null;

  const currentIndex = pool.findIndex((item) => item.id === currentId);
  if (currentIndex === -1) return pool[0];

  // Wrap to the first local download at the end so offline listening continues.
  return pool[(currentIndex + 1) % pool.length];
}

/**
 * Headless global controller for playback started from History.
 * Mounted once in the root layout so it keeps working across tab switches.
 *
 * When Autoplay is ON and a History-origin track ends:
 * - Online: advances through Browse's non-shuffled list of that audio's mode.
 * - Offline (or Browse list unavailable): falls back to local Downloads.
 */
export function AutoplayController() {
  const { isBrowseEnded, isAutoplay, currentTrack, currentMode, playTrack } =
    useTrackPlayer();

  const latestRef = useRef({
    isBrowseEnded,
    isAutoplay,
    currentTrack,
    currentMode,
    playTrack,
  });
  const inFlightRef = useRef(false);

  useEffect(() => {
    latestRef.current = {
      isBrowseEnded,
      isAutoplay,
      currentTrack,
      currentMode,
      playTrack,
    };
  });

  useEffect(() => {
    if (!isBrowseEnded) return;
    if (!latestRef.current.isAutoplay || !latestRef.current.currentTrack)
      return;
    if (playbackQueueOrigin.current !== "history") return;
    if (inFlightRef.current) return;

    const endedTrackId = latestRef.current.currentTrack.id;
    inFlightRef.current = true;

    const run = async () => {
      const isStillOwned = () =>
        playbackQueueOrigin.current === "history" &&
        latestRef.current.isBrowseEnded &&
        latestRef.current.isAutoplay &&
        latestRef.current.currentTrack?.id === endedTrackId;

      try {
        const hintedMode = playbackTrackModes.current[endedTrackId];
        const mode: AudioMode = isAudioMode(hintedMode)
          ? hintedMode
          : isAudioMode(latestRef.current.currentMode)
            ? latestRef.current.currentMode
            : "tilawat";

        // Fresh probe notices connection drops immediately instead of waiting
        // for the banner's periodic polling interval.
        const online = await performConnectivityProbe(
          PROBE_PRIMARY_TIMEOUT_MS,
          PROBE_FALLBACK_TIMEOUT_MS,
        );
        if (!isStillOwned()) return;

        if (online) {
          try {
            const browseNext = await findNextInBrowseNonShuffled(
              mode,
              endedTrackId,
            );
            if (!isStillOwned()) return;

            if (browseNext.kind === "next") {
              const next = browseNext.item;
              playbackTrackModes.current[next.$id] = mode;
              // Keep origin as "history" so this controller continues the
              // Browse non-shuffled chain for each track's mode (and switches
              // to Downloads if the device goes offline later).
              await latestRef.current.playTrack(
                {
                  id: next.$id,
                  title: next.title,
                  duration: next.duration,
                  fileId: next.fileId,
                  thumbnail: next.thumbnail,
                  youtubeId: next.youtubeId,
                  uploader: next.uploader,
                },
                mode,
              );
              return;
            }

            if (browseNext.kind === "end-of-list") {
              // End of Browse's non-shuffled list for this mode — stop like Browse.
              return;
            }
          } catch (error) {
            console.warn(
              "[Autoplay] Browse queue fetch failed, falling back to downloads:",
              error,
            );
          }
        }

        // Offline or Browse queue unavailable: play local downloads.
        const nextDownload = await getNextDownloadForFallback(
          mode,
          endedTrackId,
        );
        if (!isStillOwned() || !nextDownload) return;

        playbackTrackModes.current[nextDownload.id] = nextDownload.mode;
        await latestRef.current.playTrack(
          {
            id: nextDownload.id,
            title: nextDownload.title,
            duration: nextDownload.duration,
            fileId: nextDownload.localUri,
            thumbnail: nextDownload.thumbnail || null,
            youtubeId: "",
            uploader: null,
          },
          nextDownload.mode,
        );
      } catch (error) {
        console.warn("[Autoplay] History autoplay error:", error);
      } finally {
        inFlightRef.current = false;
      }
    };

    void run();
  }, [isBrowseEnded]);

  return null;
}
