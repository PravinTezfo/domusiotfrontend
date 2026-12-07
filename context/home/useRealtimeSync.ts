import { Dispatch, MutableRefObject, SetStateAction, useEffect, useRef } from "react";
import { collection, documentId, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { Device, HomeState } from "../../types";
import { apiFetch } from "./api";
import { handleFirestoreError, OperationType } from "./firestoreError";
import {
  activeTransition,
  chunk,
  getDeviceStatus,
  isOnValue,
  mapDevices,
  mergeDeviceData,
} from "./helpers";
import { normalizeTimerDoc } from "./timerData";
import { TransitionEntry } from "./types";

interface RealtimeArgs {
  isLoggedIn: boolean;
  controllerIds: string[];
  setState: Dispatch<SetStateAction<HomeState>>;
  transitioningRef: MutableRefObject<Record<string, TransitionEntry>>;
  updateDevice: (deviceId: string, updates: Partial<Device>) => Promise<void>;
}

// Live Firestore listeners, limited to the user's own controllers (30 IDs per query):
//  - scheduledPortChanges -> device.timer
//  - deviceData           -> on/off state, names, online/offline status
export function useRealtimeSync({
  isLoggedIn,
  controllerIds,
  setState,
  transitioningRef,
  updateDevice,
}: RealtimeArgs) {
  // keep the latest updateDevice without re-subscribing every time it changes
  const updateDeviceRef = useRef(updateDevice);
  updateDeviceRef.current = updateDevice;

  const controllerKey = [...controllerIds].sort().join(",");

  // ---- timers ----
  useEffect(() => {
    if (!isLoggedIn || !controllerKey) return;
    const ids = controllerKey.split(",");

    const unsubs = chunk(ids, 30).map((group) =>
      onSnapshot(
        query(collection(db, "scheduledPortChanges"), where("deviceID", "in", group)),
        (snapshot) => {
          snapshot.docChanges().forEach((change) => {
            const data = change.doc.data();
            const portNumber = parseInt(data.Port_Number, 10);
            const fullDeviceId = `${data.deviceID}_${portNumber}`;

            if (change.type === "removed") {
              updateDeviceRef.current(fullDeviceId, { timer: undefined });
              return;
            }
            if (change.type !== "added" && change.type !== "modified") return;

            if (data.active === true) {
              const t = normalizeTimerDoc(data);
              updateDeviceRef.current(fullDeviceId, {
                timer: {
                  type: "on",
                  time: t.time,
                  active: true,
                  onTime: t.onTime,
                  offTime: t.offTime,
                  fromDate: t.fromDate,
                  endDate: t.endDate,
                  repeatWeekly: t.repeatWeekly,
                  repeatOn: t.repeatOn,
                },
              } as Partial<Device>);
              return;
            }

            // Timer finished / cancelled: clear it, then re-read the port's real state
            updateDeviceRef.current(fullDeviceId, { timer: undefined });

            const fetchUpdatedDevice = async () => {
              try {
                const res = await apiFetch("getDeviceDetails", {
                  method: "POST",
                  body: JSON.stringify({ deviceList: [data.deviceID] }),
                });
                if (!res.ok) return;
                const json = await res.json();
                const details = Array.isArray(json.data?.devices) ? json.data.devices[0] : undefined;
                if (!details) return;

                let isOn = isOnValue(details[`Port_Status_${portNumber}`]);
                const trans = activeTransition(transitioningRef.current[fullDeviceId]);
                if (trans) isOn = trans.targetOn;
                updateDeviceRef.current(fullDeviceId, { isOn, isTransitioning: trans ? true : undefined });
              } catch (err) {
                console.error("Failed to fetch device details on schedule change", err);
              }
            };
            fetchUpdatedDevice();
            setTimeout(fetchUpdatedDevice, 2000); // allow hardware sync
            setTimeout(fetchUpdatedDevice, 5000); // fallback
          });
        },
        (error) => handleFirestoreError(error, OperationType.GET, "scheduledPortChanges"),
      ),
    );

    return () => unsubs.forEach((u) => u());
  }, [isLoggedIn, controllerKey, transitioningRef]);

  // ---- device data ----
  useEffect(() => {
    if (!isLoggedIn || !controllerKey) return;
    const ids = controllerKey.split(",");

    const unsubs = chunk(ids, 30).map((group) =>
      onSnapshot(
        query(collection(db, "deviceData"), where(documentId(), "in", group)),
        (snapshot) => {
          snapshot.docChanges().forEach((change) => {
            if (change.type !== "added" && change.type !== "modified") return;
            const docId = change.doc.id;
            const docData = change.doc.data();
            const data = docData.values || docData;

            setState((prev) =>
              mapDevices(prev, (device) => {
                if (!device.id.startsWith(docId + "_")) return device;
                const portIndex = device.id.split("_")[1];
                const hasUpdate =
                  data[`Port_Status_${portIndex}`] !== undefined ||
                  data[`label_Name_${portIndex}`] !== undefined ||
                  docData.device_status !== undefined ||
                  docData.device_Status !== undefined;
                if (!hasUpdate) return device;

                return mergeDeviceData(
                  device,
                  data,
                  getDeviceStatus(docData, device.deviceStatus || "offline"),
                  transitioningRef.current[device.id],
                );
              }),
            );
          });
        },
        (error) => handleFirestoreError(error, OperationType.GET, "deviceData"),
      ),
    );

    return () => unsubs.forEach((u) => u());
  }, [isLoggedIn, controllerKey, setState, transitioningRef]);
}
