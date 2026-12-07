import { useCallback, useEffect, useRef, useState } from "react";
import { Room } from "../../types";
import { apiFetch } from "./api";
import { buildRoom } from "./buildRoom";
import { getDeviceStatus, mapDevices, mergeDeviceData } from "./helpers";
import { fetchActiveTimers, timerFromRecord } from "./timerData";
import { HomeShared } from "./types";

// Fetching rooms / device details / timers from the API and keeping state in sync with them
export function useDevicesData(shared: HomeShared) {
  const { state, setState, setLoading, transitioningRef, mockDataRef } = shared;

  const [activeControllerIds, setActiveControllerIds] = useState<string[]>([]);
  // Whether the most recent room fetch reached the server (an empty list is a valid answer)
  const lastRoomsFetchOkRef = useRef(false);

  // Controller IDs of every room the user has
  useEffect(() => {
    if (!state.isLoggedIn) {
      setActiveControllerIds([]);
      return;
    }
    const ids = Array.from(new Set(state.rooms.flatMap((r) => r.deviceList || [])));
    setActiveControllerIds((prev) =>
      JSON.stringify([...prev].sort()) === JSON.stringify([...ids].sort()) ? prev : ids,
    );
  }, [state.isLoggedIn, state.rooms]);

  const refreshDevicesData = useCallback(
    async (deviceIds: string[]) => {
      if (deviceIds.length === 0) return;
      try {
        const res = await apiFetch("getDeviceDetails", {
          method: "POST",
          body: JSON.stringify({ deviceList: deviceIds }),
        });

        let activeTimers: Record<string, any> = {};
        try {
          activeTimers = await fetchActiveTimers(deviceIds);
        } catch (timerErr) {
          console.error("Failed to fetch timers during refresh:", timerErr);
        }

        if (!res.ok) return;
        const json = await res.json();
        const devices = json.data?.devices;
        if (!Array.isArray(devices)) return;

        setState((prev) =>
          mapDevices(prev, (device) => {
            const controllerId = deviceIds.find((id) => device.id.startsWith(id + "_"));
            if (!controllerId) return device;
            const deviceData = devices.find((d: any) => d.id === controllerId);
            if (!deviceData) return device;
            return mergeDeviceData(
              device,
              deviceData.values || deviceData,
              getDeviceStatus(deviceData),
              transitioningRef.current[device.id],
              { value: timerFromRecord(activeTimers[device.id]) },
            );
          }),
        );
      } catch (e) {
        console.error(`Failed to refresh devices ${deviceIds.join(",")} from API`, e);
      }
    },
    [setState, transitioningRef],
  );

  const refreshDeviceData = useCallback(
    (deviceId: string) => refreshDevicesData([deviceId]),
    [refreshDevicesData],
  );

  // Fetch device details once whenever the set of controllers changes
  useEffect(() => {
    if (activeControllerIds.length === 0) return;
    refreshDevicesData(activeControllerIds);
  }, [activeControllerIds, refreshDevicesData]);

  const fetchRoomsForUser = useCallback(
    async (email: string, disableLoader: boolean = false): Promise<Room[]> => {
      console.log("Fetching rooms from API for:", email);
      if (!disableLoader) setLoading(true);

      let apiRooms: Room[] = [];
      let fetchSuccessful = false;

      try {
        const roomsRes = await apiFetch(`getrooms?emailId=${encodeURIComponent(email)}`, {
          method: "GET",
          timeoutMs: 30000,
        });

        if (roomsRes.ok) {
          fetchSuccessful = true;
          const roomsJson = await roomsRes.json();
          const rawRooms = roomsJson.data || [];

          if (Array.isArray(rawRooms)) {
            const uniqueDeviceIds = Array.from(
              new Set(rawRooms.flatMap((r: any) => r.deviceList || [])),
            ) as string[];

            const detailsMap: Record<string, any> = {};
            let activeTimers: Record<string, any> = {};

            if (uniqueDeviceIds.length > 0) {
              // device details and timers load in parallel
              await Promise.all([
                (async () => {
                  try {
                    const res = await apiFetch("getDeviceDetails", {
                      method: "POST",
                      body: JSON.stringify({ deviceList: uniqueDeviceIds }),
                    });
                    if (res.ok) {
                      const json = await res.json();
                      if (Array.isArray(json.data?.devices)) {
                        json.data.devices.forEach((d: any) => {
                          detailsMap[d.id] = d;
                        });
                      }
                    }
                  } catch (err) {
                    console.error("Failed to fetch device details initially:", err);
                  }
                })(),
                (async () => {
                  try {
                    activeTimers = await fetchActiveTimers(uniqueDeviceIds);
                  } catch (timerErr) {
                    console.error("Failed to fetch timers in parallel:", timerErr);
                  }
                })(),
              ]);
            }

            apiRooms = rawRooms.map((r: any) =>
              buildRoom(r, detailsMap, activeTimers, transitioningRef.current),
            );
          }
        }
      } catch (apiError) {
        console.warn("Failed to fetch rooms/devices from API (or timeout):", apiError);
      } finally {
        if (!disableLoader) setLoading(false);
      }

      if (fetchSuccessful) {
        mockDataRef.current[email] = apiRooms;
        try {
          localStorage.setItem(`domus_cached_rooms_${email}`, JSON.stringify(apiRooms));
        } catch (e) {
          console.warn("Failed to cache rooms locally:", e);
        }

        // Refresh the UI when this is the logged-in user (equality check avoids re-render loops)
        setState((prev) => {
          if (email !== prev.email) return prev;
          if (JSON.stringify(prev.rooms) === JSON.stringify(apiRooms)) return prev;
          return { ...prev, rooms: apiRooms };
        });

        lastRoomsFetchOkRef.current = true;
        return apiRooms;
      }

      lastRoomsFetchOkRef.current = false;
      return mockDataRef.current[email] || [];
    },
    [setLoading, setState, mockDataRef, transitioningRef],
  );

  return {
    activeControllerIds,
    refreshDevicesData,
    refreshDeviceData,
    fetchRoomsForUser,
    lastRoomsFetchOkRef,
  };
}
