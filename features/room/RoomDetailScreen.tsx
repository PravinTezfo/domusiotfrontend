import React, { useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useHome, visibleRooms } from '../../context/HomeContext';
import { Header } from '../../components/Layout';
import { DeviceControl } from './DeviceControl';
import { useNotification, NotificationPopup } from '../../components/Notification';
import { Device } from '../../types';

export const RoomDetailScreen: React.FC = () => {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { state, toggleRoomPower, toggleDevice, setTimer, updateDevice, updateRoomName, fetchUserRooms } = useHome();

  const [showEditName, setShowEditName] = useState(false);
  const [editName, setEditName] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const { notification, showNotification } = useNotification();

  const handleRefresh = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await fetchUserRooms(state.email);
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, fetchUserRooms, state.email]);

  // fullRoom has every port (used for controller online status);
  // selectedRoom only has the ports the admin lets this user see.
  const fullRoom = React.useMemo(() => state.rooms.find(r => r.id === roomId), [state.rooms, roomId]);
  const selectedRoom = React.useMemo(() => (fullRoom ? visibleRooms([fullRoom])[0] : undefined), [fullRoom]);
  const visibleDevices = selectedRoom?.devices || [];

  const isAllOn = React.useMemo(() => visibleDevices.length > 0 && visibleDevices.every(d => d.isOn), [visibleDevices]);
  const isAnyOn = React.useMemo(() => visibleDevices.some(d => d.isOn), [visibleDevices]);
  const allOffline = React.useMemo(() => {
    if (visibleDevices.length === 0) return true;
    return visibleDevices.every(d => d.deviceStatus ? String(d.deviceStatus).toLowerCase() === 'offline' : false);
  }, [visibleDevices]);

  const handleUpdateName = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (editName.trim() && selectedRoom) {
      try {
        await updateRoomName(selectedRoom.id, editName.trim());
        setShowEditName(false);
        showNotification("Room name updated");
      } catch (e) {
        showNotification("Failed to update room name", 'error');
      }
    }
  }, [editName, selectedRoom, updateRoomName, showNotification]);

  const handleUpdateDevice = useCallback(async (deviceId: string, updates: Partial<Device>) => {
    try {
      await updateDevice(deviceId, updates);
      showNotification("Device updated successfully");
    } catch (e) {
      showNotification("Failed to update device", 'error');
    }
  }, [updateDevice, showNotification]);

  const handleSetTimer = useCallback(async (
    deviceId: string,
    timerDetails: {
      onTime: string;
      offTime: string;
      fromDate: string;
      endDate: string;
      repeatWeekly: boolean;
      repeatOn: string[];
      active: boolean;
    }
  ) => {
    try {
      await setTimer(deviceId, timerDetails);
    } catch (e) {
      // Toast is shown in context; rethrow so the schedule page stays open with the user's input
      throw e;
    }
  }, [setTimer]);

  if (!selectedRoom || !fullRoom) {
    return (
      <div className="p-6 text-center text-slate-400">
        Room not found.
        <button onClick={() => navigate('/')} className="block mt-4 text-indigo-400 underline mx-auto">Go Home</button>
      </div>
    );
  }

  // Controllers that still have at least one port visible to this user
  const visibleControllers = (selectedRoom.deviceList || []).filter(
    (controllerId) => visibleDevices.some(d => d.id.startsWith(controllerId + "_")),
  );

  return (
    <>
      <Header
        title={selectedRoom.name}
        subtitle={`${visibleDevices.filter(d => d.isOn).length} devices active`}
        onBack={() => navigate('/')}
        userName={state.userName}
        onRefresh={handleRefresh}
        onEdit={() => {
          setEditName(selectedRoom.name);
          setShowEditName(true);
        }}
      />

      <div className="px-6 pb-2 flex justify-between items-center">
        <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Quick Actions</span>
        <div className="flex gap-2">
          <button
            onClick={() => toggleRoomPower(selectedRoom.id, false)}
            className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase border ${!isAnyOn ? 'bg-slate-800 border-slate-700 text-slate-500' : 'bg-slate-700 border-slate-600 text-slate-200'}`}
            disabled={!isAnyOn}
          >
            All Off
          </button>
          <button
            disabled={allOffline}
            onClick={() => toggleRoomPower(selectedRoom.id, true)}
            className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase border ${allOffline ? 'bg-slate-800 border-slate-700 text-slate-500 opacity-50 cursor-not-allowed' : isAllOn ? 'bg-indigo-500 border-indigo-400 text-white' : 'bg-slate-700 border-slate-600 text-slate-200'}`}
          >
            All On
          </button>
        </div>
      </div>

      <main className="flex-1 overflow-y-auto p-6 relative">
        {isRefreshing && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 bg-indigo-500 text-white px-4 py-1 rounded-full text-xs font-bold">
            Refreshing...
          </div>
        )}

        <div className="space-y-6">
          {visibleControllers.length === 0 ? (
            <div className="text-center p-8 bg-slate-800/50 rounded-3xl border border-dashed border-slate-700 text-slate-500">
              No device found
            </div>
          ) : (
            visibleControllers.map((controllerId) => {
              const controllerDevices = (fullRoom.devices || []).filter(d => d.id.startsWith(controllerId + "_"));
              const deviceStatus = controllerDevices.length > 0
                ? (controllerDevices[0].deviceStatus || 'Offline')
                : 'Offline';
              const isOffline = String(deviceStatus).toLowerCase() === 'offline';
              const portDevices = (selectedRoom.devices || []).filter(d => d.id.startsWith(controllerId + "_"));

              return (
                <div key={controllerId} className="bg-[#141c2f] rounded-3xl border border-[#242f42]">
                  <div className="bg-slate-800 p-4 border-b border-slate-700 flex items-center justify-between rounded-t-3xl">
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Controller</span>
                      <span className="font-mono text-sm text-slate-200">{controllerId}</span>
                    </div>
                    <span className={`text-[10px] sm:text-xs px-2.5 py-1 rounded-full font-bold uppercase tracking-wider border ${
                      isOffline
                        ? 'bg-red-500/15 text-red-400 border-red-500/30'
                        : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    }`}>
                      {isOffline ? '● Offline' : '● Online'}
                    </span>
                  </div>
                  <div className="p-4 grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 sm:gap-4">
                    {portDevices.length === 0 ? (
                      <div className="col-span-2 text-xs text-slate-500 italic text-center py-4">No ports active for this controller.</div>
                    ) : (
                      portDevices.map((device) => (
                        <DeviceControl
                          key={device.id}
                          device={device}
                          onToggle={toggleDevice}
                          onSetTimer={handleSetTimer}
                          onUpdate={handleUpdateDevice}
                        />
                      ))
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </main>

      {showEditName && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/60">
          <div className="bg-slate-800 p-6 rounded-3xl w-full max-w-xs border border-white/10 shadow-2xl">
            <h4 className="text-lg font-bold mb-4 text-white">Edit Room Name</h4>
            <form onSubmit={handleUpdateName} className="space-y-4">
              <input
                type="text"
                value={editName}
                onChange={e => setEditName(e.target.value)}
                className="w-full bg-slate-700 border-none text-white p-3 rounded-xl focus:ring-2 focus:ring-indigo-500"
                autoFocus
                required
              />
              <div className="flex gap-2 mt-4">
                <button type="button" onClick={() => setShowEditName(false)} className="flex-1 py-3 text-slate-400 font-medium">Cancel</button>
                <button type="submit" className="flex-1 py-3 bg-indigo-500 rounded-xl text-white font-bold">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <NotificationPopup notification={notification} />
    </>
  );
};