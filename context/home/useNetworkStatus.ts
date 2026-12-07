import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";

// Tracks browser connectivity. onReconnect runs when the connection comes back
// (Firestore serves cached data while offline, so the caller should resync from the server).
export function useNetworkStatus(onReconnect: () => void): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const reconnectRef = useRef(onReconnect);
  reconnectRef.current = onReconnect;

  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      toast.dismiss("no-internet");
      toast.success("Back online", { id: "net-status" });
      reconnectRef.current();
    };
    const goOffline = () => setIsOnline(false);

    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    setIsOnline(navigator.onLine);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  return isOnline;
}
