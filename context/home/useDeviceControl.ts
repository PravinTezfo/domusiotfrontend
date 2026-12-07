import { useCallback } from "react";
import toast from "react-hot-toast";
import { Device } from "../../types";
import { apiFetch, sendPortChange } from "./api";
import { ensureOnline, mapDevices, patchDevices } from "./helpers";
import { HomeShared, PowerResult } from "./types";

// "light_bulb" -> "Light Bulb", matched against the server's supported type names when available
function toApiType(type: string, supportedTypes?: string[]): string {
  if (supportedTypes && supportedTypes.length > 0) {
    const match = supportedTypes.find((t) => t.toLowerCase().replace(/ /g, "_") === type.toLowerCase());
    if (match) return match;
  }
  return type
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

interface ControlDeps {
  refreshDeviceData: (deviceId: string) => Promise<void>;
  refreshDevicesData: (deviceIds: string[]) => Promise<void>;
  fetchRoomsForUser: (email: string, disableLoader?: boolean) => Promise<unknown>;
}

// Switching ports on/off and renaming / retyping them
export function useDeviceControl(
  { state, setState, roomsRef, transitioningRef }: HomeShared,
  { refreshDeviceData, refreshDevicesData, fetchRoomsForUser }: ControlDeps,
) {
  const toggleDevice = useCallback(
    async (deviceId: string) => {
      if (!ensureOnline()) return;

      let found = false;
      let newIsOn = false;
      roomsRef.current.forEach((r) => {
        const d = r.devices.find((dev) => dev.id === deviceId);
        if (d) {
          found = true;
          newIsOn = !d.isOn;
        }
      });
      if (!found) return;

      // lock the port so incoming snapshots don't flip it back for 6s
      transitioningRef.current[deviceId] = { timestamp: Date.now(), targetOn: newIsOn };
      patchDevices(setState, (d) => d.id === deviceId, () => ({ isOn: newIsOn, isTransitioning: true }));

      // The controller expects every port of the board in one payload
      const [controllerId] = deviceId.split("_");
      const controllerPayload: Record<string, string> = {};
      roomsRef.current.forEach((r) =>
        r.devices.forEach((d) => {
          if (d.id.startsWith(controllerId + "_")) {
            const pIdx = d.id.split("_")[1];
            controllerPayload[`Port_Status_${pIdx}`] = (d.id === deviceId ? newIsOn : d.isOn) ? "1" : "0";
          }
        }),
      );

      try {
        await sendPortChange({ [controllerId]: controllerPayload });
        await refreshDeviceData(controllerId);
        delete transitioningRef.current[deviceId];
        patchDevices(setState, (d) => d.id === deviceId, () => ({ isTransitioning: undefined }));
      } catch (e) {
        console.error("Failed to toggle device state", e);
        delete transitioningRef.current[deviceId];
        patchDevices(setState, (d) => d.id === deviceId, () => ({ isOn: !newIsOn, isTransitioning: undefined }));
        toast.error(`Failed to change device state. ${e instanceof Error ? e.message : "Error"}`);
      }
    },
    [roomsRef, transitioningRef, setState, refreshDeviceData],
  );

  const updateDevice = useCallback(
    async (deviceId: string, updates: Partial<Device>) => {
      setState((prev) =>
        mapDevices(prev, (dev) => {
          if (dev.id !== deviceId) return dev;
          const changed = Object.keys(updates).some((key) => {
            const k = key as keyof Device;
            if (k === "timer" && dev[k] && updates[k]) {
              return JSON.stringify(dev[k]) !== JSON.stringify(updates[k]);
            }
            return dev[k] !== updates[k];
          });
          return changed ? { ...dev, ...updates } : dev;
        }),
      );

      // Only name/type changes go to the server
      if (updates.name === undefined && updates.type === undefined) return;

      let current: Device | undefined;
      for (const r of roomsRef.current) {
        current = r.devices.find((dev) => dev.id === deviceId);
        if (current) break;
      }
      if (!current) return;

      const newName = updates.name !== undefined ? updates.name : current.name;
      const newType = updates.type !== undefined ? updates.type : current.type;
      const [controllerId, portIndexStr] = deviceId.split("_");

      try {
        await apiFetch("changeportname", {
          method: "PUT",
          body: JSON.stringify({
            deviceId: controllerId,
            portNumber: parseInt(portIndexStr, 10),
            newPortName: newName,
            portType: toApiType(newType, state.supportedTypes),
          }),
        });
        await refreshDeviceData(controllerId);
      } catch (e) {
        console.error("API error", e);
      }
    },
    [state.supportedTypes, roomsRef, setState, refreshDeviceData],
  );

  const toggleRoomPower = useCallback(
    async (roomId: string, targetState: boolean) => {
      if (!ensureOnline()) return;

      const room = roomsRef.current.find((r) => r.id === roomId);
      if (!room) return;

      // Ports hidden from the user (port_Show_N = false) are never switched by "All on/off"
      const targetIds = new Set(room.devices.filter((d) => d.visible !== false).map((d) => d.id));
      const previousOn = new Map(room.devices.map((d) => [d.id, d.isOn]));

      const now = Date.now();
      targetIds.forEach((id) => {
        transitioningRef.current[id] = { timestamp: now, targetOn: targetState };
      });

      const inRoom = (id: string) => room.devices.some((rd) => rd.id === id);
      const clearTransition = () => room.devices.forEach((d) => delete transitioningRef.current[d.id]);

      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId
            ? {
                ...r,
                devices: r.devices.map((d) =>
                  targetIds.has(d.id) ? { ...d, isOn: targetState, isTransitioning: true } : d,
                ),
              }
            : r,
        ),
      }));

      // Payload carries every port of every controller used by this room
      const payload: Record<string, Record<string, string>> = {};
      roomsRef.current.forEach((r) =>
        r.devices.forEach((d) => {
          const [controllerId, portIndex] = d.id.split("_");
          const controllerInRoom = room.devices.some((rd) => rd.id.startsWith(controllerId + "_"));
          if (!controllerInRoom) return;
          (payload[controllerId] ||= {})[`Port_Status_${portIndex}`] = (
            targetIds.has(d.id) ? targetState : d.isOn
          )
            ? "1"
            : "0";
        }),
      );

      try {
        await sendPortChange(payload);
        if (state.email) await fetchRoomsForUser(state.email, true);

        clearTransition();
        setState((prev) => ({
          ...prev,
          rooms: prev.rooms.map((r) =>
            r.id === roomId
              ? { ...r, devices: r.devices.map((d) => ({ ...d, isTransitioning: undefined })) }
              : r,
          ),
        }));
      } catch (e) {
        console.error("Failed to toggle room power state", e);
        clearTransition();
        patchDevices(
          setState,
          (d) => targetIds.has(d.id) && inRoom(d.id),
          (d) => ({ isOn: previousOn.get(d.id) ?? d.isOn, isTransitioning: undefined }),
        );
        toast.error(`Failed to change room power state. ${e instanceof Error ? e.message : "Error"}`);
      }
    },
    [state.email, roomsRef, transitioningRef, setState, fetchRoomsForUser],
  );

  // Switches a set of ports on or off (voice commands). One request with only the ports that
  // change, grouped by controller; skips offline controllers; keeps only confirmed changes.
  const setDevicesPower = useCallback(
    async (deviceIds: string[], on: boolean): Promise<PowerResult> => {
      const result: PowerResult = { changed: 0, alreadyInState: 0, offline: 0, failed: 0 };
      if (!ensureOnline()) {
        result.offline = deviceIds.length;
        return result;
      }

      const wanted = new Set(deviceIds);
      const toChange: Device[] = [];
      roomsRef.current.forEach((r) =>
        r.devices.forEach((d) => {
          if (!wanted.has(d.id)) return;
          wanted.delete(d.id); // a device listed in two rooms counts once
          if (String(d.deviceStatus || "").toLowerCase() === "offline") result.offline++;
          else if (d.isOn === on) result.alreadyInState++;
          else toChange.push(d);
        }),
      );
      if (toChange.length === 0) return result;

      const payload: Record<string, Record<string, string>> = {};
      toChange.forEach((d) => {
        const [controllerId, portIndex] = d.id.split("_");
        (payload[controllerId] ||= {})[`Port_Status_${portIndex}`] = on ? "1" : "0";
      });

      const ids = new Set(toChange.map((d) => d.id));
      const now = Date.now();
      ids.forEach((id) => {
        transitioningRef.current[id] = { timestamp: now, targetOn: on };
      });
      patchDevices(setState, (d) => ids.has(d.id), () => ({ isOn: on, isTransitioning: true }));

      let confirmed = new Set<string>();
      try {
        const response = await sendPortChange(payload);
        const perController = (response && response.deviceResponse) || {};
        confirmed = new Set(Object.keys(payload).filter((c) => perController[c]?.status === "Success"));
      } catch (e) {
        console.error("Failed to change devices", e);
      }

      toChange.forEach((d) => {
        if (confirmed.has(d.id.split("_")[0])) result.changed++;
        else result.failed++;
      });

      ids.forEach((id) => delete transitioningRef.current[id]);
      // keep confirmed changes, revert the rest
      patchDevices(
        setState,
        (d) => ids.has(d.id),
        (d) => ({ isOn: confirmed.has(d.id.split("_")[0]) ? on : !on, isTransitioning: undefined }),
      );
      refreshDevicesData(Object.keys(payload));

      return result;
    },
    [roomsRef, transitioningRef, setState, refreshDevicesData],
  );

  return { toggleDevice, updateDevice, toggleRoomPower, setDevicesPower };
}
