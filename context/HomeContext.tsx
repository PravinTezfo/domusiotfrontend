import React, { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { HomeState, Room } from "../types";
import { useAdmin } from "./home/useAdmin";
import { useDeviceControl } from "./home/useDeviceControl";
import { useDevicesData } from "./home/useDevicesData";
import { useNetworkStatus } from "./home/useNetworkStatus";
import { useProfile } from "./home/useProfile";
import { useRealtimeSync } from "./home/useRealtimeSync";
import { useSession } from "./home/useSession";
import { useTimers } from "./home/useTimers";
import { useTypeMaster } from "./home/useTypeMaster";
import { HomeContextType, HomeShared, TransitionEntry } from "./home/types";

export type { PowerResult } from "./home/types";

const HomeContext = createContext<HomeContextType | undefined>(undefined);

export const HomeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [state, setState] = useState<HomeState>({
    rooms: [],
    userName: "",
    email: "",
    isLoggedIn: false,
    role: "user",
  });
  const [loading, setLoading] = useState(false);
  const [isRestoring, setIsRestoring] = useState(true);

  const roomsRef = useRef<Room[]>(state.rooms);
  const transitioningRef = useRef<Record<string, TransitionEntry>>({});
  const mockDataRef = useRef<Record<string, Room[]>>({}); // API failover store

  useEffect(() => {
    roomsRef.current = state.rooms;
  }, [state.rooms]);

  const shared: HomeShared = {
    state,
    setState,
    setLoading,
    setIsRestoring,
    roomsRef,
    transitioningRef,
    mockDataRef,
  };

  useTypeMaster(setState);

  const { activeControllerIds, refreshDevicesData, refreshDeviceData, fetchRoomsForUser, lastRoomsFetchOkRef } =
    useDevicesData(shared);

  // Resync from the server when the connection returns (Firestore only had cached data while offline)
  const { isOnline, recheckConnection } = useNetworkStatus(
    useCallback(() => {
      const ids = Array.from(new Set(roomsRef.current.flatMap((r) => r.deviceList || [])));
      if (ids.length) refreshDevicesData(ids);
    }, [refreshDevicesData]),
  );

  const session = useSession(shared, { fetchRoomsForUser, lastRoomsFetchOkRef });
  const control = useDeviceControl(shared, { refreshDeviceData, refreshDevicesData, fetchRoomsForUser });
  const timers = useTimers(shared, { refreshDeviceData, fetchRoomsForUser });
  const profile = useProfile(shared);
  const admin = useAdmin(shared);

  useRealtimeSync({
    isLoggedIn: state.isLoggedIn,
    controllerIds: activeControllerIds,
    setState,
    transitioningRef,
    updateDevice: control.updateDevice,
  });

  return (
    <HomeContext.Provider
      value={{
        state,
        loading,
        isRestoring,
        isOnline,
        recheckConnection,
        ...session,
        ...control,
        ...timers,
        ...profile,
        ...admin,
        fetchUserRooms: fetchRoomsForUser,
      }}
    >
      {children}
    </HomeContext.Provider>
  );
};

// Rooms as the user should see them: ports hidden by the admin (port_Show_N = false) removed
export const visibleRooms = (rooms: Room[]): Room[] =>
  rooms.map((r) => ({ ...r, devices: (r.devices || []).filter((d) => d.visible !== false) }));

// A room is online when the browser has internet AND every controller in it reports online.
// Pass the unfiltered room (state.rooms entry), not visibleRooms() output, so hidden ports still count.
// Change `every` to `some` if one live controller should be enough.
export const isRoomOnline = (room: Room, netOnline: boolean = true): boolean => {
  if (!netOnline) return false;
  const controllers = room.deviceList || [];
  if (controllers.length === 0) return false;
  return controllers.every((id) => {
    const port = room.devices.find((d) => d.id.startsWith(id + "_"));
    return String(port?.deviceStatus || "offline").toLowerCase() === "online";
  });
};

export const useHome = () => {
  const context = useContext(HomeContext);
  if (!context) throw new Error("useHome must be used within a HomeProvider");
  return context;
};
