import { Dispatch, SetStateAction } from "react";
import toast from "react-hot-toast";
import { Device, DeviceType, HomeState } from "../../types";
import { TransitionEntry } from "./types";

export const TRANSITION_MS = 6000;

export const getIconForRoomName = (name: string): string => {
  const n = name.toLowerCase();
  if (n.includes("living")) return "🛋️";
  if (n.includes("bed")) return "🛏️";
  if (n.includes("kitchen")) return "🍳";
  if (n.includes("bath") || n.includes("wash")) return "🛁";
  if (n.includes("office") || n.includes("study")) return "🖥️";
  if (n.includes("garage")) return "🚗";
  if (n.includes("dining")) return "🍽️";
  if (n.includes("tv") || n.includes("media")) return "📺";
  return "🏠";
};

export const getDeviceTypeFromName = (name: string): DeviceType => {
  const n = name.toLowerCase();
  if (n.includes("fan")) return DeviceType.FAN;
  if (n.includes("tv")) return DeviceType.TV;
  if (n.includes("ac")) return DeviceType.AC;
  if (n.includes("heater") || n.includes("geyser") || n.includes("boiler")) return DeviceType.HEATER;
  if (n.includes("pump")) return DeviceType.WATER_PUMP;
  if (n.includes("plug") || n.includes("socket")) return DeviceType.PLUG_POINT;
  if (n.includes("other")) return DeviceType.OTHER;
  return DeviceType.LIGHT;
};

export const isOnValue = (v: unknown): boolean =>
  v === "1" || v === 1 || v === true || String(v).toLowerCase() === "on";

export const getDeviceStatus = (src: any, fallback = "offline"): string =>
  src?.device_status || src?.device_Status || fallback;

// Returns the entry only while its 6s lock is still active
export const activeTransition = (t?: TransitionEntry): TransitionEntry | undefined =>
  t && Date.now() - t.timestamp < TRANSITION_MS ? t : undefined;

export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// Guard for actions that need the network. Shows a toast and returns false when offline.
export function ensureOnline(): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    toast.error("No internet connection", { id: "no-internet" });
    return false;
  }
  return true;
}

// Merge fresh controller data into one device. Returns the SAME object when nothing changed.
// Pass timerPatch only when the timer should be compared/replaced too (API refresh).
export function mergeDeviceData(
  device: Device,
  data: any,
  devStatus: string,
  trans: TransitionEntry | undefined,
  timerPatch?: { value: Device["timer"] },
): Device {
  const portIndex = device.id.split("_")[1];
  const labelKey = `label_Name_${portIndex}`;
  const active = activeTransition(trans);
  const belongsToTransition = !!active;

  const newIsOn = active ? active.targetOn : isOnValue(data[`Port_Status_${portIndex}`]);
  const newName = data[labelKey] || device.name;
  const newType = data[labelKey] ? getDeviceTypeFromName(newName) : device.type;
  const newVisible = data[`port_Show_${portIndex}`] !== false;
  const timerChanged = timerPatch
    ? JSON.stringify(device.timer) !== JSON.stringify(timerPatch.value)
    : false;

  const unchanged =
    device.isOn === newIsOn &&
    device.name === newName &&
    device.type === newType &&
    !!device.isTransitioning === belongsToTransition &&
    device.deviceStatus === devStatus &&
    device.visible === newVisible &&
    !timerChanged;
  if (unchanged) return device;

  return {
    ...device,
    isOn: newIsOn,
    name: newName,
    type: newType,
    isTransitioning: belongsToTransition || undefined,
    deviceStatus: devStatus,
    visible: newVisible,
    ...(timerPatch ? { timer: timerPatch.value } : {}),
  };
}

// Apply fn to every device; returns the same state object if nothing changed
export function mapDevices(state: HomeState, fn: (device: Device) => Device): HomeState {
  let changed = false;
  const rooms = state.rooms.map((room) => {
    let roomChanged = false;
    const devices = room.devices.map((d) => {
      const next = fn(d);
      if (next !== d) roomChanged = true;
      return next;
    });
    if (roomChanged) {
      changed = true;
      return { ...room, devices };
    }
    return room;
  });
  return changed ? { ...state, rooms } : state;
}

// Unconditionally patch the devices that match
export function patchDevices(
  setState: Dispatch<SetStateAction<HomeState>>,
  shouldPatch: (d: Device) => boolean,
  patch: (d: Device) => Partial<Device>,
) {
  setState((prev) => ({
    ...prev,
    rooms: prev.rooms.map((room) => ({
      ...room,
      devices: room.devices.map((d) => (shouldPatch(d) ? { ...d, ...patch(d) } : d)),
    })),
  }));
}
