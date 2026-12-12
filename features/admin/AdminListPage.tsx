import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useHome } from "../../context/HomeContext";
import { Header } from "../../components/Layout";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../../firebase";
import { toAdminDeviceRow } from "../../context/home/useAdmin";

const DEVICE_POLL_MS = 15000; // fallback refresh if the live listener fails

export const AdminListPage: React.FC = () => {
  const { type } = useParams<{ type: string }>();
  const navigate = useNavigate();
  const { getAdminList, adminResetPassword, adminSetUserStatus, state } = useHome();
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Row actions (users only): the row whose sheet is open, and the step awaiting confirmation
  const [selected, setSelected] = useState<any | null>(null);
  const [confirming, setConfirming] = useState<"reset" | "status" | null>(null);
  const [busy, setBusy] = useState(false);

  const closeSheet = () => {
    if (busy) return;
    setSelected(null);
    setConfirming(null);
  };

  const runAction = async () => {
    if (!selected || !confirming) return;
    const email = selected.id || selected.email;
    const isActiveUser = selected.status?.toString().toUpperCase() === "ACTIVE";
    setBusy(true);
    try {
      if (confirming === "reset") await adminResetPassword(email);
      else await adminSetUserStatus(email, isActiveUser ? "INACTIVE" : "ACTIVE");
      setSelected(null);
      setConfirming(null);
      await loadData();
    } catch {
      // the context already showed an error toast; keep the sheet open to retry
    } finally {
      setBusy(false);
    }
  };

  const loadData = async () => {
    if (type) {
      try {
        const res = await getAdminList(type);
        setData(res);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    }
  };

  const handleRefresh = () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    loadData();
  };

  useEffect(() => {
    // Total Devices loads through the live listener below
    if (type !== "total_devices") loadData();
  }, [type]);

  // Total Devices: keep Online/Offline live. The backend writes device_Status to
  // Firestore deviceData/{id} whenever a controller connects or disconnects, so we
  // listen to that collection (public-read, same as the user screens do).
  // If the listener fails, fall back to re-reading the list every 15s.
  useEffect(() => {
    if (type !== "total_devices") return;
    let pollTimer: ReturnType<typeof setInterval> | undefined;

    const unsub = onSnapshot(
      collection(db, "deviceData"),
      (snapshot) => {
        const rows = snapshot.docs
          .map((doc) => toAdminDeviceRow({ id: doc.id, ...doc.data() }))
          .sort((a, b) => String(a.id).localeCompare(String(b.id)));
        setData(rows);
        setLoading(false);
      },
      (err) => {
        console.error("Live device status listener failed, polling instead", err);
        if (!pollTimer) {
          loadData();
          pollTimer = setInterval(() => {
            if (document.visibilityState === "visible") loadData();
          }, DEVICE_POLL_MS);
        }
      },
    );

    return () => {
      unsub();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [type]);

  const getTitle = () => {
    switch (type) {
      case "total_users":
        return "Total Users";
      case "active_users":
        return "Active Users";
      case "inactive_users":
        return "Inactive Users";
      case "total_devices":
        return "Total Devices";
      default:
        return "List";
    }
  };

  // Determine Headers based on type
  const isDeviceList = type === "total_devices";
  const headers = isDeviceList
    ? ["Device Name", "Added", "Status", "Device Status"]
    : ["First Name", "Last Name", "Email", "Added", "Status", "Actions"];

  return (
    <>
      <Header
        title={getTitle()}
        onBack={() => navigate(-1)}
        userName={state.userName}
        onRefresh={handleRefresh}
      />
      <div 
        className="flex-1 overflow-y-auto p-4 relative"
      >
        {isRefreshing && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 bg-indigo-500 text-white px-4 py-1 rounded-full text-xs font-bold animate-bounce shadow-lg">
            Refreshing...
          </div>
        )}
        {loading ? (
          <div className="flex justify-center p-8">
            <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-700">
            <table className="w-full text-sm text-left text-slate-300">
              <thead className="text-xs text-slate-400 uppercase bg-slate-800 border-b border-slate-700">
                <tr>
                  {headers.map((h, i) =>
                    h === "Actions" ? (
                      <th key={i} className="sticky right-0 bg-slate-800 px-2 py-3 w-12">
                        <span className="sr-only">Actions</span>
                      </th>
                    ) : (
                      <th
                        key={i}
                        className="px-4 py-3 font-bold whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {data.map((row, idx) => {
                  const isActive =
                    row.status?.toString().toUpperCase() === "ACTIVE";
                  return (
                    <tr
                      key={row.id || idx}
                      onClick={() => {
                        if (!isDeviceList && row.email) {
                          navigate(
                            `/admin/user/${encodeURIComponent(row.email)}`,
                          );
                        }
                      }}
                      className={`group bg-slate-900 border-b border-slate-800 last:border-none hover:bg-slate-800/50 transition-colors ${!isDeviceList ? "cursor-pointer" : ""}`}
                    >
                      <td className="px-4 py-3 font-medium text-white">
                        {row.col1}
                      </td>
                      {!isDeviceList && (
                        <td className="px-4 py-3">{row.col2}</td>
                      )}
                      {!isDeviceList && (
                        <td className="px-4 py-3 text-slate-400 font-mono text-xs">
                          {row.email}
                        </td>
                      )}
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                        {row.col3}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-1 rounded text-[10px] uppercase font-bold ${
                            isActive
                              ? "bg-green-500/10 text-green-400"
                              : "bg-slate-700 text-slate-400"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      {isDeviceList && (
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-1 rounded text-[10px] uppercase font-bold ${
                              row.deviceStatus === 'Online'
                                ? "bg-indigo-500/10 text-indigo-400"
                                : "bg-red-500/10 text-red-400"
                            }`}
                          >
                            {row.deviceStatus}
                          </span>
                        </td>
                      )}
                      {!isDeviceList && (
                        // stays visible at the right edge while the table scrolls sideways
                        <td className="sticky right-0 bg-slate-900 group-hover:bg-slate-800 px-2 py-2 transition-colors">
                          <button
                            type="button"
                            aria-label={`Actions for ${row.email}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirming(null);
                              setSelected(row);
                            }}
                            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-700"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {data.length === 0 && (
                  <tr>
                    <td
                      colSpan={headers.length}
                      className="p-8 text-center text-slate-500 italic"
                    >
                      No records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && (
        <div className="absolute inset-0 z-[110] flex items-end bg-black/60" onClick={closeSheet}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Actions for ${selected.email}`}
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-slate-900 border-t border-slate-700/60 rounded-t-3xl p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col gap-4"
          >
            {(() => {
              const isActiveUser = selected.status?.toString().toUpperCase() === "ACTIVE";
              const name = [selected.col1, selected.col2].filter((v: string) => v && v !== "-").join(" ");

              if (confirming) {
                const copy = confirming === "reset"
                  ? {
                      title: "Reset password?",
                      body: `${selected.email}'s password changes to the default password. They'll have to set a new one the next time they log in.`,
                      action: "Reset password",
                      danger: false,
                    }
                  : isActiveUser
                    ? {
                        title: "Make this user inactive?",
                        body: `${selected.email} won't be able to log in. If they're signed in on a phone, they'll be signed out the next time the app opens. You can make them active again any time.`,
                        action: "Make inactive",
                        danger: true,
                      }
                    : {
                        title: "Make this user active?",
                        body: `${selected.email} will be able to log in again.`,
                        action: "Make active",
                        danger: false,
                      };
                return (
                  <>
                    <h2 className="text-lg font-bold text-white">{copy.title}</h2>
                    <p className="text-sm text-slate-400 leading-relaxed">{copy.body}</p>
                    <div className="flex gap-3 mt-2">
                      <button
                        type="button"
                        onClick={() => setConfirming(null)}
                        disabled={busy}
                        className="flex-1 py-3 rounded-2xl bg-slate-800 text-slate-300 font-semibold disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={runAction}
                        disabled={busy}
                        className={`flex-1 py-3 rounded-2xl font-bold text-white disabled:opacity-50 ${
                          copy.danger ? "bg-red-500 hover:bg-red-600" : "bg-indigo-500 hover:bg-indigo-600"
                        }`}
                      >
                        {busy ? "Please wait…" : copy.action}
                      </button>
                    </div>
                  </>
                );
              }

              return (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      {name && <h2 className="text-lg font-bold text-white truncate">{name}</h2>}
                      <p className={`${name ? "text-sm text-slate-400" : "text-lg font-bold text-white"} truncate`}>{selected.email}</p>
                    </div>
                    <span className={`shrink-0 px-2 py-1 rounded text-[10px] uppercase font-bold ${isActiveUser ? "bg-green-500/10 text-green-400" : "bg-slate-700 text-slate-400"}`}>
                      {selected.status}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirming("reset")}
                      className="w-full flex items-center gap-3 p-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-left text-white font-semibold"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-indigo-400" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                      Reset password
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirming("status")}
                      className={`w-full flex items-center gap-3 p-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-left font-semibold ${isActiveUser ? "text-red-400" : "text-green-400"}`}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></svg>
                      {isActiveUser ? "Make inactive" : "Make active"}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/admin/user/${encodeURIComponent(selected.email)}`)}
                      className="w-full flex items-center gap-3 p-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-left text-slate-300 font-semibold"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
                      Manage rooms
                    </button>
                  </div>
                  <button type="button" onClick={closeSheet} className="w-full py-3 text-slate-400 font-medium">
                    Close
                  </button>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </>
  );
};
