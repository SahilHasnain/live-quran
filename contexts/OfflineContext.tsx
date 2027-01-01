import { usePathname, useRouter } from "expo-router";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export const OFFLINE_BANNER_HEIGHT = 30;
export const OFFLINE_BANNER_GAP = 8;
const BASE_HEADER_TOP_PADDING = 56; // matches pt-14 on tab headers

const PRIMARY_PROBE_URL = "https://sgp.cloud.appwrite.io/v1/health";
const FALLBACK_PROBE_URL = "https://www.gstatic.com/generate_204";
const PRIMARY_TIMEOUT_MS = 5000;
const FALLBACK_TIMEOUT_MS = 4000;
const ONLINE_POLL_INTERVAL_MS = 40_000;
const OFFLINE_POLL_INTERVAL_MS = 12_000;

async function probeUrl(url: string, timeoutMs: number): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const separator = url.includes("?") ? "&" : "?";
  // Cache-busting query ensures an offline device never gets a cached response.
  const probeTarget = `${url}${separator}__nc=${Date.now()}`;

  try {
    // mode "no-cors" avoids CORS rejections on web; any resolved HTTP response
    // (even 401/404) proves the internet is reachable.
    await fetch(probeTarget, {
      method: "GET",
      mode: "no-cors",
      cache: "no-store",
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function performConnectivityProbe(
  primaryTimeoutMs: number = PRIMARY_TIMEOUT_MS,
  fallbackTimeoutMs: number = FALLBACK_TIMEOUT_MS,
): Promise<boolean> {
  const primaryOk = await probeUrl(PRIMARY_PROBE_URL, primaryTimeoutMs);
  if (primaryOk) return true;
  // Fallback probe avoids false "offline" if only our backend is briefly slow.
  return probeUrl(FALLBACK_PROBE_URL, fallbackTimeoutMs);
}

interface OfflineContextValue {
  isOffline: boolean;
  isChecking: boolean;
  hasCheckedInitially: boolean;
  checkNow: () => Promise<void>;
  /** Extra top spacing to add to normal header/list offsets while offline. */
  offlineHeaderExtra: number;
}

const OfflineContext = createContext<OfflineContextValue | undefined>(
  undefined,
);

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();

  const [isOffline, setIsOffline] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [hasCheckedInitially, setHasCheckedInitially] = useState(false);

  const isOfflineRef = useRef(false);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const hasCheckedInitiallyRef = useRef(false);
  const initialRouteHandledRef = useRef(false);

  const checkNow = useCallback((): Promise<void> => {
    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    setIsChecking(true);
    const run = (async () => {
      try {
        const online = await performConnectivityProbe();
        isOfflineRef.current = !online;
        setIsOffline(!online);
      } catch {
        isOfflineRef.current = true;
        setIsOffline(true);
      } finally {
        setIsChecking(false);
        if (!hasCheckedInitiallyRef.current) {
          hasCheckedInitiallyRef.current = true;
          setHasCheckedInitially(true);
        }
      }
    })().finally(() => {
      inFlightRef.current = null;
    });

    inFlightRef.current = run;
    return run;
  }, []);

  // Initial connectivity check on app open.
  useEffect(() => {
    void checkNow();
  }, [checkNow]);

  // Periodic checks (faster while offline so the banner disappears quickly
  // once internet comes back). Paused while app is in background.
  useEffect(() => {
    const intervalMs = isOffline
      ? OFFLINE_POLL_INTERVAL_MS
      : ONLINE_POLL_INTERVAL_MS;
    const id = setInterval(() => {
      if (AppState.currentState === "active") {
        void checkNow();
      }
    }, intervalMs);
    return () => clearInterval(id);
  }, [isOffline, checkNow]);

  // Re-check immediately when the app returns to the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void checkNow();
      }
    });
    return () => subscription.remove();
  }, [checkNow]);

  // Web browser native online/offline events (built-in, no package).
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const handleOnline = () => {
      void checkNow();
    };
    const handleOffline = () => {
      void checkNow();
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [checkNow]);

  // Cold start only: if app opened offline on a direct route (e.g. deep link to
  // /listen), move once to Downloads. Index route handles itself via index.tsx.
  // Never auto-navigate on later connectivity drops.
  useEffect(() => {
    if (!hasCheckedInitially || initialRouteHandledRef.current) return;
    initialRouteHandledRef.current = true;

    if (!isOffline) return;

    const normalizedPath = (pathname || "/").replace(/\/$/, "") || "/";
    if (
      normalizedPath === "/" ||
      normalizedPath === "/(tabs)" ||
      normalizedPath.endsWith("/downloads")
    ) {
      return;
    }

    router.replace("/(tabs)/downloads");
  }, [hasCheckedInitially, isOffline, pathname, router]);

  const offlineHeaderExtra = useMemo(() => {
    if (!isOffline) return 0;
    return Math.max(
      0,
      insets.top +
        OFFLINE_BANNER_HEIGHT +
        OFFLINE_BANNER_GAP -
        BASE_HEADER_TOP_PADDING,
    );
  }, [insets.top, isOffline]);

  const value = useMemo<OfflineContextValue>(
    () => ({
      isOffline,
      isChecking,
      hasCheckedInitially,
      checkNow,
      offlineHeaderExtra,
    }),
    [isOffline, isChecking, hasCheckedInitially, checkNow, offlineHeaderExtra],
  );

  return (
    <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>
  );
}

export function useOffline() {
  const context = useContext(OfflineContext);
  if (!context) {
    throw new Error("useOffline must be used within OfflineProvider");
  }
  return context;
}
