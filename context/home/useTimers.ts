import { useCallback } from "react";
import toast from "react-hot-toast";
import { apiFetch } from "./api";
import { ensureOnline, patchDevices } from "./helpers";
import { HomeShared, TimerDetails } from "./types";

interface TimerDeps {
  refreshDeviceData: (deviceId: string) => Promise<void>;
  fetchRoomsForUser: (email: string, disableLoader?: boolean) => Promise<unknown>;
}

// Add / cancel port schedules (stored in Firestore: scheduledPortChanges)
export function useTimers(
  { state, setState }: HomeShared,
  { refreshDeviceData, fetchRoomsForUser }: TimerDeps,
) {
  const setTimer = useCallback(
    async (deviceId: string, timerDetails: TimerDetails) => {
      if (!ensureOnline()) throw new Error("No internet connection");
      const [controllerId, portIndexStr] = deviceId.split("_");

      try {
        const res = await apiFetch("addTimer", {
          method: "POST",
          body: JSON.stringify({
            deviceID: controllerId,
            Port_Number: portIndexStr,
            onTime: timerDetails.onTime,
            offTime: timerDetails.offTime,
            fromDate: timerDetails.fromDate,
            endDate: timerDetails.endDate,
            repeatWeekly: timerDetails.repeatWeekly,
            repeatOn: timerDetails.repeatOn,
            active: timerDetails.active,
            durationMin: timerDetails.durationMin,
          }),
        });
        if (!res.ok) throw new Error(`Failed to set timer: ${res.status}`);

        patchDevices(
          setState,
          (d) => d.id === deviceId,
          () => ({
            timer: {
              type: "on" as const,
              time: `${timerDetails.fromDate} ${timerDetails.onTime}`,
              active: timerDetails.active,
              onTime: timerDetails.onTime,
              offTime: timerDetails.offTime,
              fromDate: timerDetails.fromDate,
              endDate: timerDetails.endDate,
              repeatWeekly: timerDetails.repeatWeekly,
              repeatOn: timerDetails.repeatOn,
              durationMin: timerDetails.durationMin,
            },
          }),
        );

        toast.success("Timer configured successfully!");
        if (state.email) await fetchRoomsForUser(state.email, true);
      } catch (e) {
        console.error("Failed to set timer", e);
        toast.error("Failed to set timer");
        throw e;
      }
    },
    [state.email, setState, fetchRoomsForUser],
  );

  const deleteTimer = useCallback(
    async (deviceId: string, _currentTimer?: any) => {
      if (!ensureOnline()) throw new Error("No internet connection");
      const [controllerId, portIndexStr] = deviceId.split("_");

      try {
        // Backend removes the schedule and tells the device (ClearSchedule)
        const res = await apiFetch("deleteTimer", {
          method: "POST",
          body: JSON.stringify({ deviceID: controllerId, Port_Number: portIndexStr }),
          timeoutMs: 30000,
        });
        if (!res.ok) throw new Error(`Failed to remove timer: ${res.status}`);

        localStorage.removeItem(`domus_adv_timer_${deviceId}`);
        patchDevices(setState, (d) => d.id === deviceId, () => ({ timer: undefined }));

        toast.success("Timer cancelled successfully!");
        await refreshDeviceData(controllerId);
      } catch (e) {
        console.error("Failed to cancel timer in backend/Firestore", e);
        toast.error("Failed to cancel timer");
        throw e;
      }
    },
    [setState, refreshDeviceData],
  );

  // Geyser / pump "Turn ON now": ON now and OFF after `minutes` (0 = OFF now)
  const startGeyserTimer = useCallback(
    async (deviceId: string, minutes: number) => {
      if (!ensureOnline()) throw new Error("No internet connection");
      const [controllerId, portIndexStr] = deviceId.split("_");
      try {
        const res = await apiFetch("geyserTimer", {
          method: "POST",
          body: JSON.stringify({ deviceID: controllerId, Port_Number: Number(portIndexStr), seconds: Math.round(minutes * 60) }),
          timeoutMs: 70000,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.message || `Failed: ${res.status}`);
        patchDevices(
          setState,
          (d) => d.id === deviceId,
          () => ({ isOn: minutes > 0, geyserEndsAt: json.endsAt ?? undefined }),
        );
        toast.success(minutes > 0 ? `ON for ${minutes} min` : "Turned OFF");
      } catch (e: any) {
        console.error("Failed to run now", e);
        toast.error(e?.name === "AbortError" ? "Device did not respond" : e?.message || "Failed");
        throw e;
      }
    },
    [setState],
  );

  // Geyser / pump Timer page: how long the port stays ON each time it is switched ON (10-1800 s)
  const setPortTimer = useCallback(
    async (deviceId: string, seconds: number) => {
      if (!ensureOnline()) throw new Error("No internet connection");
      const [controllerId, portIndexStr] = deviceId.split("_");
      try {
        const res = await apiFetch("portTimer", {
          method: "POST",
          body: JSON.stringify({ deviceID: controllerId, Port_Number: Number(portIndexStr), seconds }),
          timeoutMs: 30000,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.message || `Failed to save timer: ${res.status}`);
        patchDevices(setState, (d) => d.id === deviceId, () => ({ autoOffSec: seconds }));
        toast.success("Timer saved");
      } catch (e: any) {
        console.error("Failed to save port timer", e);
        toast.error(e?.message || "Failed to save timer");
        throw e;
      }
    },
    [setState],
  );

  return { setTimer, deleteTimer, startGeyserTimer, setPortTimer };
}
