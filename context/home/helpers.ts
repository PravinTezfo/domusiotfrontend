import { Dispatch, SetStateAction } from "react";
import toast from "react-hot-toast";
import { Device, DeviceType, HomeState, PortKind } from "../../types";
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
  // Geyser and water pump come only from the admin's mark (port_Kind_N), never from the name
  if (n.includes("heater") || n.includes("geyser") || n.includes("boiler") || n.includes("pump")) return DeviceType.OTHER;
  if (n.includes("plug") || n.includes("socket")) return DeviceType.PLUG_POINT;
  if (n.includes("other")) return DeviceType.OTHER;
  return DeviceType.LIGHT;
};

// Port kind set by the admin, or undefined for a normal port
export const getPortKind = (data: any, portIndex: string | number): PortKind | undefined => {
  const k = data?.[`port_Kind_${portIndex}`];
  return k === "geyser" || k === "pump" ? k : undefined;
};

// Device type for a port: the admin's mark wins over the name
export const getPortType = (name: string, kind?: PortKind): DeviceType =>
  kind === "geyser" ? DeviceType.HEATER : kind === "pump" ? DeviceType.WATER_PUMP : getDeviceTypeFromName(name);

export const getGeyserEndsAt = (data: any, portIndex: string | number): number | undefined => {
  const v = data?.[`autoOff_EndsAt_${portIndex}`];
  return typeof v === "number" ? v : undefined;
};

export const AUTO_OFF_DEFAULT_SEC = 15 * 60;
// Geyser / pump run time in seconds (port_Timer_N); undefined for normal ports
export const getAutoOffSec = (data: any, portIndex: string | number): number | undefined => {
  if (!getPortKind(data, portIndex)) return undefined;
  const v = Number(data?.[`port_Timer_${portIndex}`]);
  return Number.isInteger(v) && v >= 10 && v <= 1800 ? v : AUTO_OFF_DEFAULT_SEC;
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
  const newKind = getPortKind(data, portIndex);
  const newType = data[labelKey] || newKind !== device.kind ? getPortType(newName, newKind) : device.type;
  const newVisible = data[`port_Show_${portIndex}`] !== false;
  const newEndsAt = getGeyserEndsAt(data, portIndex);
  const newAutoOff = getAutoOffSec(data, portIndex);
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
    device.kind === newKind &&
    device.geyserEndsAt === newEndsAt &&
    device.autoOffSec === newAutoOff &&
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
    kind: newKind,
    geyserEndsAt: newEndsAt,
    autoOffSec: newAutoOff,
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
