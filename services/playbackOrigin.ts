export type PlaybackQueueOrigin = "browse" | "downloads" | "history";
export type PlaybackAudioMode = "tilawat" | "translation" | "tafseer";

/**
 * Tracks which list screen started the current on-demand playback so only that
 * list's autoplay handler advances to the next track when a track ends.
 */
export const playbackQueueOrigin: { current: PlaybackQueueOrigin } = {
  current: "browse",
};

/**
 * Remembers the mode each on-demand track was started with so History-origin
 * autoplay always follows the current audio's own mode.
 */
export const playbackTrackModes: {
  current: Record<string, PlaybackAudioMode>;
} = {
  current: {},
};
