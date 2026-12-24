import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { Device } from "../../types";
import { chunk } from "./helpers";

// Normalise a scheduledPortChanges document
export function normalizeTimerDoc(data: any) {
  return {
    ...data,
    time: data.fromDate && data.onTime ? `${data.fromDate} ${data.onTime}` : "",
    onTime: data.onTime || "",
    offTime: data.offTime || "",
    fromDate: data.fromDate || "",
    endDate: data.endDate || "",
    repeatWeekly: data.repeatWeekly !== undefined ? data.repeatWeekly : false,
    repeatOn: data.repeatOn || [],
    durationMin: typeof data.durationMin === "number" ? data.durationMin : undefined,
  };
}

// Device.timer value from a normalised record (undefined when there is none)
export function timerFromRecord(rec: any): Device["timer"] | undefined {
  if (!rec) return undefined;
  return {
    type: rec.change_to === "1" ? "on" : "off",
    time: rec.time,
    active: true,
    onTime: rec.onTime || "",
    offTime: rec.offTime || "",
    fromDate: rec.fromDate || "",
    endDate: rec.endDate || "",
    repeatWeekly: rec.repeatWeekly !== undefined ? rec.repeatWeekly : false,
    repeatOn: rec.repeatOn || [],
    durationMin: rec.durationMin,
  } as Device["timer"];
}

// Active timers for these controllers, keyed by "<controllerId>_<port>"
export async function fetchActiveTimers(deviceIds: string[]): Promise<Record<string, any>> {
  const timers: Record<string, any> = {};
  await Promise.all(
    chunk(deviceIds, 30).map(async (ids) => {
      const q = query(
        collection(db, "scheduledPortChanges"),
        where("active", "==", true),
        where("deviceID", "in", ids),
      );
      const snap = await getDocs(q);
      snap.forEach((doc) => {
        const data = doc.data();
        const port = parseInt(data.Port_Number, 10);
        timers[`${data.deviceID}_${port}`] = normalizeTimerDoc(data);
      });
    }),
  );
  return timers;
}
