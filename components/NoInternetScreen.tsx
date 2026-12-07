import React, { useState } from "react";
import { useHome } from "../context/HomeContext";

// Full-screen "No internet" page, like a mobile app. Covers the whole app while offline;
// the screens underneath stay mounted, so nothing is lost when the connection returns.
export const NoInternetScreen: React.FC = () => {
  const { isOnline, recheckConnection } = useHome();
  const [checking, setChecking] = useState(false);
  const [stillOffline, setStillOffline] = useState(false);

  if (isOnline) return null;

  const retry = async () => {
    if (checking) return;
    setChecking(true);
    setStillOffline(false);
    const ok = await recheckConnection();
    setChecking(false);
    if (!ok) setStillOffline(true);
  };

  return (
    <div
      role="alert"
      className="fixed inset-0 z-[100] flex justify-center bg-slate-900"
    >
      <div className="w-full max-w-md h-full flex flex-col items-center justify-center px-8 text-center">
        <div className="w-28 h-28 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center mb-8">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="52"
            height="52"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#f87171"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 20h.01" />
            <path d="M8.5 16.43a5 5 0 0 1 7 0" />
            <path d="M5 12.86a10 10 0 0 1 5.17-2.69" />
            <path d="M19 12.86a10 10 0 0 0-2-1.83" />
            <path d="M2 8.82a15 15 0 0 1 4.17-2.65" />
            <path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76" />
            <path d="m2 2 20 20" />
          </svg>
        </div>

        <h1 className="text-2xl font-bold text-white">No Internet Connection</h1>
        <p className="text-slate-400 text-sm mt-3 leading-relaxed">
          Check your Wi-Fi or mobile data and try again. Device status and controls will return
          automatically once you&apos;re back online.
        </p>

        <button
          onClick={retry}
          disabled={checking}
          className="mt-8 w-full max-w-xs py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-70 text-white font-bold transition active:scale-95 flex items-center justify-center gap-2"
        >
          {checking && (
            <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          )}
          {checking ? "Checking..." : "Try Again"}
        </button>

        {stillOffline && !checking && (
          <p className="text-xs text-red-400 mt-3">Still no connection.</p>
        )}
      </div>
    </div>
  );
};
