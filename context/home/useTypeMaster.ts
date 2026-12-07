import { Dispatch, SetStateAction, useEffect } from "react";
import { HomeState } from "../../types";
import { apiFetch } from "./api";

const CACHE_KEY = "domus_cached_typemaster";

// Loads device icons + supported types (cached copy first, then the API)
export function useTypeMaster(setState: Dispatch<SetStateAction<HomeState>>) {
  useEffect(() => {
    const apply = (data: any) =>
      setState((prev) => ({ ...prev, deviceIcons: data.icons, supportedTypes: data.type }));

    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed.icons) apply(parsed);
      } catch (e) {
        console.warn("Error parsing cached typemaster:", e);
      }
    }

    (async () => {
      try {
        const res = await apiFetch("gettypemaster", { method: "GET", timeoutMs: 10000 });
        if (res.ok) {
          const data = await res.json();
          if (data.icons) {
            apply(data);
            localStorage.setItem(CACHE_KEY, JSON.stringify(data));
          }
        }
      } catch (err) {
        console.warn("Failed to fetch type master (or timed out):", err);
      }
    })();
  }, [setState]);
}
