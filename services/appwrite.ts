import { Client, Databases, Query } from "appwrite";

const APPWRITE_ENDPOINT = "https://sgp.cloud.appwrite.io/v1";
const APPWRITE_PROJECT_ID = "698e91f800372012b43e";
const DATABASE_ID = "698e92a6000bac6e6ccd";

const COLLECTIONS = {
  tilawat: "69958c840037f54329ad",
  tafseer: "698e9541000e01bf8db5",
  translation: "6995f0c800001f018b86",
} as const;

const BUCKETS = {
  tilawat: "69958cf3001a3bb3e6dd",
  tafseer: "698e92c5001a5b8a75c0",
  translation: "6995f0f4002cb3539d2a",
} as const;

export type AudioMode = keyof typeof COLLECTIONS;

/**
 * GitHub assets fallback for Tilawat mode.
 * Used only when Appwrite is unavailable (API or storage).
 */
const GITHUB_ASSETS_REPO = "SahilHasnain/quran-audio-assets";
const GITHUB_ASSETS_BRANCH = "main";

const GITHUB_MANIFEST_URLS = [
  `https://cdn.jsdelivr.net/gh/${GITHUB_ASSETS_REPO}@${GITHUB_ASSETS_BRANCH}/manifest.json`,
  `https://raw.githubusercontent.com/${GITHUB_ASSETS_REPO}/${GITHUB_ASSETS_BRANCH}/manifest.json`,
];

// jsDelivr has a 20 MB per-file limit; raw.githubusercontent.com serves our
// compact ~32k mono m4a files without that restriction.
const GITHUB_DEFAULT_AUDIO_BASE_URL = `https://raw.githubusercontent.com/${GITHUB_ASSETS_REPO}/${GITHUB_ASSETS_BRANCH}/tilawat/audio`;

interface GithubAudioManifestDocument {
  $id: string;
  title: string;
  fileId: string;
  duration: number;
  youtubeId: string;
  thumbnail: string | null;
  uploader: string | null;
  uploadDate?: string | null;
  order?: number | null;
}

interface GithubAudioManifest {
  version: string;
  mode?: "tilawat";
  audioBaseUrl?: string;
  audioExtension?: string;
  documents: GithubAudioManifestDocument[];
}

let cachedGithubManifest: GithubAudioManifest | null = null;
let githubManifestPromise: Promise<GithubAudioManifest> | null = null;

const client = new Client()
  .setEndpoint(APPWRITE_ENDPOINT)
  .setProject(APPWRITE_PROJECT_ID);

const databases = new Databases(client);

export interface QuranAudio {
  $id: string;
  title: string;
  fileId: string;
  duration: number;
  youtubeId: string;
  thumbnail: string | null;
  uploader: string | null;
  uploadDate: string | null;
  order?: number | null;
}

// Keep old name as alias for backward compat
export type TilawatAudio = QuranAudio;

export function getThumbnailUrl(youtubeId: string): string {
  return `https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`;
}

export function isRemoteAudioUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

export function isGithubAssetUrl(value: string): boolean {
  return (
    (value.includes("cdn.jsdelivr.net/gh/") &&
      value.includes(GITHUB_ASSETS_REPO)) ||
    value.includes(`raw.githubusercontent.com/${GITHUB_ASSETS_REPO}`)
  );
}

function joinUrl(base: string, file: string): string {
  return `${base.replace(/\/+$/, "")}/${file.replace(/^\/+/, "")}`;
}

/** Build the CDN URL for a Tilawat YouTube ID (used for storage-level fallback). */
export function getGithubTilawatAudioUrl(youtubeId: string): string {
  const base =
    cachedGithubManifest?.audioBaseUrl || GITHUB_DEFAULT_AUDIO_BASE_URL;
  const ext = cachedGithubManifest?.audioExtension || "m4a";
  return joinUrl(base, `${youtubeId}.${ext}`);
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 10000,
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`GitHub manifest HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function loadGithubManifest(): Promise<GithubAudioManifest> {
  if (cachedGithubManifest) return cachedGithubManifest;
  if (githubManifestPromise) return githubManifestPromise;

  githubManifestPromise = (async () => {
    let lastError: unknown = null;
    for (const url of GITHUB_MANIFEST_URLS) {
      try {
        const data = (await fetchJsonWithTimeout(url)) as GithubAudioManifest;
        if (!data || !Array.isArray(data.documents)) {
          throw new Error("Invalid GitHub audio manifest");
        }
        cachedGithubManifest = data;
        return data;
      } catch (error) {
        lastError = error;
        console.warn(`[GithubAudio] Failed to load ${url}:`, error);
      }
    }
    githubManifestPromise = null;
    throw lastError instanceof Error
      ? lastError
      : new Error("GitHub audio manifest unavailable");
  })();

  return githubManifestPromise;
}

export async function fetchGithubAudios(
  limit = 25,
  offset = 0,
  search?: string,
): Promise<{ documents: QuranAudio[]; total: number }> {
  const manifest = await loadGithubManifest();
  const audioBaseUrl = manifest.audioBaseUrl || GITHUB_DEFAULT_AUDIO_BASE_URL;
  const query = search?.trim().toLowerCase() || "";

  const all: QuranAudio[] = manifest.documents
    .filter((doc) => Boolean(doc.youtubeId))
    .map((doc, index) => {
      const fileName =
        doc.fileId || `${doc.youtubeId}.${manifest.audioExtension || "m4a"}`;
      return {
        $id: doc.$id || doc.youtubeId,
        title: doc.title,
        // Use the full CDN URL so playback, history and downloads all resolve
        // this audio without needing Appwrite storage.
        fileId: isRemoteAudioUrl(fileName)
          ? fileName
          : joinUrl(audioBaseUrl, fileName),
        duration: Number(doc.duration) || 0,
        youtubeId: doc.youtubeId,
        thumbnail: doc.thumbnail || getThumbnailUrl(doc.youtubeId),
        uploader: doc.uploader ?? null,
        uploadDate: doc.uploadDate ?? null,
        order: doc.order ?? index + 1,
      };
    })
    .filter((doc) => !query || doc.title.toLowerCase().includes(query));

  return {
    documents: all.slice(offset, offset + limit),
    total: all.length,
  };
}

export function getAudioFileUrl(
  fileId: string,
  mode: AudioMode = "tilawat",
): string {
  if (isRemoteAudioUrl(fileId)) return fileId;
  const bucketId = BUCKETS[mode];
  return `${APPWRITE_ENDPOINT}/storage/buckets/${bucketId}/files/${fileId}/download?project=${APPWRITE_PROJECT_ID}`;
}

export function getAudioViewUrl(
  fileId: string,
  mode: AudioMode = "tilawat",
): string {
  if (isRemoteAudioUrl(fileId)) return fileId;
  const bucketId = BUCKETS[mode];
  return `${APPWRITE_ENDPOINT}/storage/buckets/${bucketId}/files/${fileId}/view?project=${APPWRITE_PROJECT_ID}`;
}

/** Fallback URL used when Appwrite metadata loads but its storage file fails. */
export function getAudioFallbackUrl(
  youtubeId: string,
  mode: AudioMode = "tilawat",
): string | null {
  if (mode !== "tilawat" || !youtubeId) return null;
  return getGithubTilawatAudioUrl(youtubeId);
}

export function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

const APPWRITE_TIMEOUT_MS = 10000;

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Appwrite request timed out")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function fetchAudios(
  mode: AudioMode = "tilawat",
  limit = 25,
  offset = 0,
  search?: string,
): Promise<{ documents: QuranAudio[]; total: number }> {
  const queries = [
    Query.limit(limit),
    Query.offset(offset),
    Query.orderAsc("order"),
    Query.orderDesc("$createdAt"),
  ];

  if (search && search.trim()) {
    queries.push(Query.contains("title", search.trim()));
  }

  try {
    const response = await withTimeout(
      databases.listDocuments(DATABASE_ID, COLLECTIONS[mode], queries),
      APPWRITE_TIMEOUT_MS,
    );

    return {
      documents: response.documents as unknown as QuranAudio[],
      total: response.total,
    };
  } catch (error) {
    if (mode !== "tilawat") throw error;
    console.warn(
      "[Appwrite] Tilawat unavailable, falling back to GitHub assets:",
      error,
    );
    return fetchGithubAudios(limit, offset, search);
  }
}

// Backward compat alias
export const fetchAllTilawatAudios = (
  limit?: number,
  offset?: number,
  search?: string,
) => fetchAudios("tilawat", limit, offset, search);
