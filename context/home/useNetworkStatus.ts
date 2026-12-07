import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { CONFIG } from "../../config";

const ONLINE_CHECK_MS = 15000; // how often to verify while online
const OFFLINE_CHECK_MS = 4000; // how often to retry while offline
const PROBE_TIMEOUT_MS = 5000;
const FAILS_BEFORE_OFFLINE = 2; // avoids flicker on one dropped request

// navigator.onLine only says "a network is attached" (Wi-Fi with no internet still reports true),
// so we also try to reach the backend. no-cors: any HTTP answer counts, a network failure rejects.
async function probe(): Promise<boolean> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    await fetch(`${CONFIG.API_URL}/?_=${Date.now()}`, {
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

// Tracks real connectivity. onReconnect runs when the connection comes back
// (Firestore serves cached data while offline, so the caller resyncs from the server).
export function useNetworkStatus(onReconnect: () => void) {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const onlineRef = useRef(isOnline);
  const failsRef = useRef(0);
  const reconnectRef = useRef(onReconnect);
  reconnectRef.current = onReconnect;

  const apply = useCallback((online: boolean) => {
    if (onlineRef.current === online) return;
    onlineRef.current = online;
    setIsOnline(online);
    if (online) {
      toast.success("Back online", { id: "net-status" });
      reconnectRef.current();
    }
  }, []);

  // immediate=true (Try again button): one failed probe is enough to stay offline
  const check = useCallback(
    async (immediate: boolean): Promise<boolean> => {
      const ok = await probe();
      if (ok) {
        failsRef.current = 0;
        apply(true);
      } else {
        failsRef.current += 1;
        if (immediate || failsRef.current >= FAILS_BEFORE_OFFLINE) apply(false);
      }
      return ok;
    },
    [apply],
  );

  useEffect(() => {
    const goOffline = () => {
      failsRef.current = FAILS_BEFORE_OFFLINE;
      apply(false);
    };
    const goOnline = () => {
      check(true);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") check(false);
    };

    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    document.addEventListener("visibilitychange", onVisible);

    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const loop = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible") await check(false);
      if (!stopped) timer = setTimeout(loop, onlineRef.current ? ONLINE_CHECK_MS : OFFLINE_CHECK_MS);
    };
    loop();

    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [apply, check]);

  const recheckConnection = useCallback(() => check(true), [check]);

  return { isOnline, recheckConnection };
}
