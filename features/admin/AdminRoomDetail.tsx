import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useHome } from "../../context/HomeContext";
import { Header } from "../../components/Layout";
import { PortKind, Room } from "../../types";
import { useNotification, NotificationPopup } from "../../components/Notification";

const KIND_OPTIONS: { label: string; value: PortKind | undefined; on: string }[] = [
  { label: 'Normal', value: undefined, on: 'bg-slate-600' },
  { label: 'Geyser', value: 'geyser', on: 'bg-orange-500' },
  { label: 'Pump', value: 'pump', on: 'bg-sky-500' },
];

export const AdminRoomDetail: React.FC = () => {
  const { email, roomId } = useParams<{ email: string; roomId: string }>();
  const navigate = useNavigate();
  const { fetchUserRooms, adminAddDevice, adminRemoveDevice, adminUpdateRoomName, adminSetPortVisibility, adminSetPortKind, getAdminList, loading, state } = useHome();

  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAddDevice, setShowAddDevice] = useState(false);
  const [showEditName, setShowEditName] = useState(false);
  const [editName, setEditName] = useState("");
  const [newDeviceId, setNewDeviceId] = useState("");
  const [allDevices, setAllDevices] = useState<any[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [removeConfirmation, setRemoveConfirmation] = useState<{ isOpen: boolean; deviceId: string | null }>({ isOpen: false, deviceId: null });

  // Notification State
  const { notification, showNotification } = useNotification();

  // Ports whose visibility change is being saved
  const [savingPorts, setSavingPorts] = useState<Set<string>>(new Set());

  const setPortVisibleLocally = (portId: string, visible: boolean) =>
    setRoom((prev) => prev && {
      ...prev,
      devices: (prev.devices || []).map((d) => (d.id === portId ? { ...d, visible } : d)),
    });

  const handleToggleVisibility = async (portId: string, currentlyVisible: boolean) => {
    if (savingPorts.has(portId)) return;
    const [controllerId, portIndex] = portId.split("_");
    const show = !currentlyVisible;

    setPortVisibleLocally(portId, show);
    setSavingPorts((prev) => new Set(prev).add(portId));
    try {
      await adminSetPortVisibility(controllerId, Number(portIndex), show);
    } catch (e: any) {
      setPortVisibleLocally(portId, currentlyVisible);
      showNotification(e?.message || "Couldn't update the port. Try again.", 'error');
    } finally {
      setSavingPorts((prev) => {
        const next = new Set(prev);
        next.delete(portId);
        return next;
      });
    }
  };

  const setPortKindLocally = (portId: string, kind: PortKind | undefined) =>
    setRoom((prev) => prev && {
      ...prev,
      devices: (prev.devices || []).map((d) => (d.id === portId ? { ...d, kind } : d)),
    });

  // Normal / Geyser / Pump switch (admin only; default Normal)
  const handleSetKind = async (portId: string, current: PortKind | undefined, next: PortKind | undefined) => {
    if (savingPorts.has(portId) || current === next) return;
    const [controllerId, portIndex] = portId.split("_");

    setPortKindLocally(portId, next);
    setSavingPorts((prev) => new Set(prev).add(portId));
    try {
      await adminSetPortKind(controllerId, Number(portIndex), next ?? null);
    } catch (e: any) {
      setPortKindLocally(portId, current);
      showNotification(e?.message || "Couldn't update the port. Try again.", 'error');
    } finally {
      setSavingPorts((prev) => {
        const n = new Set(prev);
        n.delete(portId);
        return n;
      });
    }
  };

  const loadData = async (disableLoader = false) => {
    if (email) {
      setError(null);
      try {
        const rooms = await fetchUserRooms(email, disableLoader);
        const r = rooms.find((rm) => String(rm.id) === String(roomId));
        if (r) {
          setRoom(r);
        } else {
          setError("Room not found");
        }
      } catch (err: any) {
        setError(err.message || "Failed to load room details");
      } finally {
        setIsRefreshing(false);
      }
    }
  };

  const isAllOn = (room?.devices || []).every(d => d.isOn) ?? false;

  const handleRefresh = () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    loadData();
  };

  useEffect(() => {
    loadData();
  }, [email, roomId]);

  const handleOpenAddDevice = async () => {
    setShowAddDevice(true);
    setLoadingDevices(true);
    try {
      const devices = await getAdminList("total_devices");
      const inactiveDevices = devices.filter((d: any) => d.status === 'Inactive');
      setAllDevices(inactiveDevices);
      if (inactiveDevices.length > 0) {
        setNewDeviceId(inactiveDevices[0].id);
      }
    } catch (e) {
      showNotification("Failed to fetch devices", 'error');
    } finally {
      setLoadingDevices(false);
    }
  };

  const handleAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !roomId) return;
    try {
      await adminAddDevice(email, roomId, newDeviceId);
      setNewDeviceId("");
      setShowAddDevice(false);
      await loadData();
      showNotification("Device added successfully");
    } catch (e) {
      showNotification("Failed to add device", 'error');
    }
  };

  const handleRemoveClick = (deviceId: string) => {
    setRemoveConfirmation({ isOpen: true, deviceId });
  };

  const confirmRemove = async () => {
    if (!email || !roomId || !removeConfirmation.deviceId) return;
    try {
      await adminRemoveDevice(email, roomId, removeConfirmation.deviceId);
      setRemoveConfirmation({ isOpen: false, deviceId: null });
      await loadData();
      showNotification("Device removed successfully");
    } catch (e) {
      showNotification("Failed to remove device", 'error');
    }
  };

  const cancelRemove = () => {
    setRemoveConfirmation({ isOpen: false, deviceId: null });
  };

  const handleUpdateName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !roomId || !editName.trim()) return;
    try {
      await adminUpdateRoomName(email, roomId, editName.trim());
      setShowEditName(false);
      await loadData();
      showNotification("Room name updated successfully");
    } catch (e) {
      showNotification("Failed to update room name", 'error');
    }
  };

  if (error) {
    return (
      <>
        <Header title="Error" onBack={() => navigate(-1)} />
        <div className="p-12 text-center">
          <div className="text-red-500 text-4xl mb-4">⚠️</div>
          <h3 className="text-white font-bold text-lg mb-2">{error}</h3>
          <p className="text-slate-400 text-sm mb-6">We couldn't find the room you're looking for or there was a connection issue.</p>
          <button 
            onClick={() => loadData()}
            className="bg-slate-800 text-white px-6 py-2 rounded-xl font-bold border border-slate-700"
          >
            Try Again
          </button>
        </div>
      </>
    );
  }

  if (!room) {
    return (
      <>
        <Header title="Loading..." onBack={() => navigate(-1)} />
        <div className="p-6 text-center text-slate-400">
          Fetching room details...
        </div>
      </>
    );
  }

  return (
    <>
      <Header
        title={room.name}
        subtitle={`Admin View • ${email}`}
        onBack={() => navigate(`/admin/user/${encodeURIComponent(email!)}`)}
        userName={state.userName}
        onEdit={() => {
          setEditName(room.name);
          setShowEditName(true);
        }}
        onRefresh={handleRefresh}
      />

      <main 
        className="flex-1 overflow-y-auto p-6 relative"
      >
        {isRefreshing && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 bg-indigo-500 text-white px-4 py-1 rounded-full text-xs font-bold animate-bounce shadow-lg">
            Refreshing...
          </div>
        )}
        <div className="flex justify-between items-center mb-6">
          <div>
            <h2 className="text-lg font-bold">Devices</h2>
            <div className="flex gap-2 mt-1">
              <button 
                disabled
                title="Control disabled in Admin view"
                className="px-3 py-1 rounded-full text-[10px] font-bold uppercase bg-slate-800 border border-slate-700 text-slate-500 cursor-not-allowed opacity-40"
              >
                All Off
              </button>
              <button 
                disabled
                title="Control disabled in Admin view"
                className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase border cursor-not-allowed opacity-40 ${isAllOn ? 'bg-indigo-500/50 border-indigo-400/30 text-white' : 'bg-slate-800 border-slate-700 text-slate-500'}`}
              >
                All On
              </button>
            </div>
          </div>
          <button
            onClick={handleOpenAddDevice}
            className="bg-indigo-500 hover:bg-indigo-600 text-white px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 shadow-lg shadow-indigo-500/20"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="12" x2="12" y1="5" y2="19" />
              <line x1="5" x2="19" y1="12" y2="12" />
            </svg>
            Add Device
          </button>
        </div>

        <div className="space-y-6">
          {!room.deviceList || room.deviceList.length === 0 ? (
            <div className="text-center p-8 bg-slate-800/50 rounded-3xl border border-dashed border-slate-700 text-slate-500">
              No device found
            </div>
          ) : (
            room.deviceList.map((controllerId) => (
              <div key={controllerId} className="bg-slate-800/30 rounded-3xl border border-slate-700/50 overflow-hidden">
                <div className="bg-slate-800 p-4 border-b border-slate-700 flex items-center justify-between group">
                  <div className="flex flex-col">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Controller</span>
                    <span className="font-mono text-sm text-slate-200">{controllerId}</span>
                  </div>
                  <button
                    onClick={() => handleRemoveClick(controllerId)}
                    className="p-2 bg-red-500 text-white rounded-xl hover:bg-red-600 transition-colors shadow-lg shadow-red-500/20"
                    title="Remove Controller"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="5" y1="12" x2="19" y2="12"></line>
                    </svg>
                  </button>
                </div>
                <div className="p-4 space-y-3">
                  {(room.devices || []).filter(d => d.id.startsWith(controllerId + "_")).length === 0 ? (
                    <div className="text-xs text-slate-500 italic">No ports active for this controller.</div>
                  ) : (
                    (room.devices || []).filter(d => d.id.startsWith(controllerId + "_")).map((device) => {
                      const visible = device.visible !== false;
                      const saving = savingPorts.has(device.id);
                      return (
                        <div
                          key={device.id}
                          className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                            visible ? 'bg-slate-800/50 border-slate-700/50' : 'bg-slate-900/60 border-dashed border-slate-700'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className={`text-sm font-bold truncate ${visible ? 'text-slate-200' : 'text-slate-500'}`}>{device.name}</div>
                            <div className="text-[10px] text-slate-500 font-mono">{device.id}</div>
                            {!visible && <div className="text-[11px] text-amber-400/90 mt-0.5">Hidden from user</div>}
                            {device.kind === 'geyser' && <span className="inline-block mt-1 text-[11px] font-semibold px-2 py-px rounded-full bg-orange-500/15 text-orange-300">Geyser</span>}
                            {device.kind === 'pump' && <span className="inline-block mt-1 text-[11px] font-semibold px-2 py-px rounded-full bg-sky-500/15 text-sky-300">Water pump</span>}
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            {/* current port state, read-only */}
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                                device.isOn
                                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                  : 'bg-slate-700/60 text-slate-400 border-slate-600'
                              }`}
                            >
                              {device.isOn ? 'On' : 'Off'}
                            </span>
                            {/* show / hide this port in the user's app */}
                            <label className="flex flex-col items-center gap-1 cursor-pointer">
                              <span className="text-[9px] font-semibold text-slate-500">Show</span>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={visible}
                                aria-label={`Show ${device.name} to user`}
                                disabled={saving}
                                onClick={() => handleToggleVisibility(device.id, visible)}
                                className={`w-10 h-5 rounded-full relative transition-colors duration-300 disabled:opacity-60 ${visible ? 'bg-indigo-500' : 'bg-slate-600'}`}
                              >
                                <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition duration-300 ${visible ? 'right-0.5' : 'left-0.5'}`} />
                              </button>
                            </label>
                            {/* Normal / Geyser / Pump: only the admin can set this */}
                            <div className="flex flex-col items-center gap-1">
                              <span className="text-[9px] font-semibold text-slate-500">Type</span>
                              <div role="radiogroup" aria-label={`${device.name} type`} className="flex bg-slate-900 border border-slate-700 rounded-lg p-0.5">
                                {KIND_OPTIONS.map((opt) => {
                                  const selected = (device.kind ?? undefined) === opt.value;
                                  return (
                                    <button
                                      key={opt.label}
                                      type="button"
                                      role="radio"
                                      aria-checked={selected}
                                      disabled={saving}
                                      onClick={() => handleSetKind(device.id, device.kind, opt.value)}
                                      className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors disabled:opacity-60 ${
                                        selected ? `${opt.on} text-white` : 'text-slate-500 hover:text-slate-300'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </main>

      {showAddDevice && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/60">
          <div className="bg-slate-800 p-6 rounded-3xl w-full max-w-xs border border-white/10 shadow-2xl">
            <h4 className="text-lg font-bold mb-4 text-white">Add Device</h4>
            {loadingDevices ? (
              <div className="text-center text-slate-400 py-4">Loading devices...</div>
            ) : (
              <form onSubmit={handleAddDevice} className="space-y-4">
                {allDevices.length === 0 ? (
                  <div className="text-slate-400 text-sm text-center py-2">No devices available.</div>
                ) : (
                  <select
                    value={newDeviceId}
                    onChange={(e) => setNewDeviceId(e.target.value)}
                    className="w-full bg-slate-700 border-none text-white p-3 rounded-xl focus:ring-2 focus:ring-indigo-500 font-mono"
                    required
                  >
                    {allDevices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.id}
                      </option>
                    ))}
                  </select>
                )}
                <div className="flex gap-2 mt-4">
                  <button
                    type="button"
                    onClick={() => setShowAddDevice(false)}
                    className="flex-1 py-3 text-slate-400 font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loading || allDevices.length === 0}
                    className="flex-1 py-3 bg-indigo-500 rounded-xl text-white font-bold disabled:opacity-50"
                  >
                    {loading ? "Adding..." : "Add"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {removeConfirmation.isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/60">
          <div className="bg-slate-800 p-6 rounded-3xl w-full max-w-xs border border-white/10 shadow-2xl">
            <h4 className="text-lg font-bold mb-4 text-white">Remove Device</h4>
            <p className="text-slate-400 text-sm mb-6">
              Are you sure you want to remove device <span className="font-mono text-white">{removeConfirmation.deviceId}</span> from this room?
            </p>
            <div className="flex gap-2">
              <button
                onClick={cancelRemove}
                className="flex-1 py-3 text-slate-400 font-medium"
              >
                Cancel
              </button>
              <button
                onClick={confirmRemove}
                className="flex-1 py-3 bg-red-500 rounded-xl text-white font-bold"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditName && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/60">
          <div className="bg-slate-800 p-6 rounded-3xl w-full max-w-xs border border-white/10 shadow-2xl">
            <h4 className="text-lg font-bold mb-4 text-white">Edit Room Name</h4>
            <form onSubmit={handleUpdateName} className="space-y-4">
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full bg-slate-700 border-none text-white p-3 rounded-xl focus:ring-2 focus:ring-indigo-500"
                autoFocus
                required
              />
              <div className="flex gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => setShowEditName(false)}
                  className="flex-1 py-3 text-slate-400 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 bg-indigo-500 rounded-xl text-white font-bold"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Notification Popup */}
      <NotificationPopup notification={notification} />
    </>
  );
};
