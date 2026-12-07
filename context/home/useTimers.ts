import { useCallback } from "react";
import toast from "react-hot-toast";
import { collection, deleteDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebase";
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
    async (deviceId: string, currentTimer?: any) => {
      if (!ensureOnline()) throw new Error("No internet connection");
      const [controllerId, portIndexStr] = deviceId.split("_");

      try {
        const q = query(
          collection(db, "scheduledPortChanges"),
          where("deviceID", "==", controllerId),
          where("Port_Number", "==", portIndexStr),
        );
        const snap = await getDocs(q);

        // when a specific timer is given, delete only the matching document(s)
        let docs = snap.docs;
        if (currentTimer) {
          docs = docs.filter((doc) => {
            const data = doc.data();
            return (
              (!currentTimer.onTime || data.onTime === currentTimer.onTime) &&
              (!currentTimer.offTime || data.offTime === currentTimer.offTime) &&
              (!currentTimer.fromDate || data.fromDate === currentTimer.fromDate) &&
              (!currentTimer.endDate || data.endDate === currentTimer.endDate) &&
              (currentTimer.repeatWeekly === undefined || data.repeatWeekly === currentTimer.repeatWeekly)
            );
          });
        }
        await Promise.all(docs.map((doc) => deleteDoc(doc.ref)));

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

  return { setTimer, deleteTimer };
}
