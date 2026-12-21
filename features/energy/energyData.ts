import { DeviceType, Room } from "../../types";
import { apiFetch, throwApiError } from "../../context/home/api";

export type PeriodKey = "day" | "week" | "month" | "prev";
export const PERIOD_KEYS: PeriodKey[] = ["day", "week", "month", "prev"];

export interface EnergyPort {
  deviceId: string;
  port: number;
  watts: number;
  hours: Record<PeriodKey, number>;
  kwh: Record<PeriodKey, number>;
  cmpKwh: Record<PeriodKey, number>;
}

export interface EnergyData {
  generatedAt: number;
  periods: Record<PeriodKey, { start: number; end: number; cmpStart: number; cmpEnd: number }>;
  series: Record<PeriodKey, { starts: number[]; kwh: number[] }>;
  ports: EnergyPort[];
}

// One port as the energy pages show it: API numbers joined with the room / port names
export interface PortRow extends EnergyPort {
  key: string; // `${controllerId}_${port}`, same id the rest of the app uses
  name: string;
  type: DeviceType;
  roomId: string;
  roomName: string;
  roomIcon: string;
}

export const TYPE_ICON: Record<string, string> = {
  [DeviceType.LIGHT]: "💡",
  [DeviceType.FAN]: "🌀",
  [DeviceType.TV]: "📺",
  [DeviceType.AC]: "❄️",
  [DeviceType.HEATER]: "🔥",
  [DeviceType.WATER_PUMP]: "💧",
  [DeviceType.PLUG_POINT]: "🔌",
  [DeviceType.OTHER]: "⚙️",
};

// Quick picks on the wattage page, by port type
export const WATT_PRESETS: Record<string, number[]> = {
  [DeviceType.LIGHT]: [9, 12, 20, 40],
  [DeviceType.FAN]: [50, 60, 75],
  [DeviceType.TV]: [80, 120, 150],
  [DeviceType.AC]: [1000, 1500, 2000],
  [DeviceType.HEATER]: [1000, 2000, 3000],
  [DeviceType.WATER_PUMP]: [370, 750, 1100],
  [DeviceType.PLUG_POINT]: [100, 500, 1000],
  [DeviceType.OTHER]: [10, 100, 500],
};

export const controllerIds = (rooms: Room[]): string[] =>
  Array.from(new Set(rooms.flatMap((r) => r.deviceList || [])));

// Visible ports of every room, in room order: [{ key, controllerId, port, name, type, room }]
export function listPorts(rooms: Room[]) {
  const out: { key: string; controllerId: string; port: number; name: string; type: DeviceType; room: Room }[] = [];
  const seen = new Set<string>();
  for (const room of rooms) {
    for (const d of room.devices || []) {
      if (d.visible === false || seen.has(d.id)) continue;
      const cut = d.id.lastIndexOf("_");
      const controllerId = d.id.slice(0, cut);
      const port = Number(d.id.slice(cut + 1));
      if (!controllerId || !Number.isInteger(port)) continue;
      seen.add(d.id);
      out.push({ key: d.id, controllerId, port, name: d.name, type: d.type, room });
    }
  }
  return out;
}

export function joinPorts(rooms: Room[], data: EnergyData): PortRow[] {
  const byKey = new Map(data.ports.map((p) => [`${p.deviceId}_${p.port}`, p]));
  const zero = { day: 0, week: 0, month: 0, prev: 0 };
  return listPorts(rooms).map((p) => {
    const e = byKey.get(p.key);
    return {
      deviceId: p.controllerId,
      port: p.port,
      watts: e?.watts ?? 0,
      hours: e?.hours ?? zero,
      kwh: e?.kwh ?? zero,
      cmpKwh: e?.cmpKwh ?? zero,
      key: p.key,
      name: p.name,
      type: p.type,
      roomId: p.room.id,
      roomName: p.room.name,
      roomIcon: p.room.icon,
    };
  });
}

export async function fetchEnergy(deviceList: string[]): Promise<EnergyData> {
  const res = await apiFetch("energy", { method: "POST", body: JSON.stringify({ deviceList }), timeoutMs: 20000 });
  if (!res.ok) await throwApiError(res, "Could not load energy data");
  return (await res.json()).data;
}

export async function fetchPortWatts(deviceList: string[]): Promise<Record<string, Record<string, number>>> {
  const res = await apiFetch("getportwatts", { method: "POST", body: JSON.stringify({ deviceList }), timeoutMs: 20000 });
  if (!res.ok) await throwApiError(res, "Could not load port wattage");
  return (await res.json()).watts || {};
}

export async function savePortWatts(changes: { deviceId: string; portNumber: number; watts: number }[]): Promise<void> {
  const res = await apiFetch("portwatts", { method: "PUT", body: JSON.stringify({ changes }), timeoutMs: 20000 });
  if (!res.ok) await throwApiError(res, "Could not save port wattage");
}

// "16.2", "0.84", "188"
export const fmtKwh = (v: number): string => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
