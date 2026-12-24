import { Device, DeviceType, PortKind, Room } from "../../types";
import {
  activeTransition,
  getDeviceStatus,
  getAutoOffSec,
  getGeyserEndsAt,
  getIconForRoomName,
  getPortKind,
  getPortType,
  isOnValue,
} from "./helpers";
import { timerFromRecord } from "./timerData";
import { TransitionEntry } from "./types";

// Turn a raw /getrooms entry into a Room with exactly 6 ports per controller
export function buildRoom(
  raw: any,
  detailsMap: Record<string, any>,
  activeTimers: Record<string, any>,
  transitions: Record<string, TransitionEntry>,
): Room {
  const devices: Device[] = [];
  // unique controllers, so duplicates don't produce extra ports
  const controllers = Array.from(new Set(raw.deviceList || [])) as string[];

  controllers.forEach((controllerId) => {
    const details = detailsMap[controllerId];

    for (let i = 0; i < 6; i++) {
      const fullId = `${controllerId}_${i}`;

      let isOn = false;
      let name = `Port ${i + 1}`;
      let type = DeviceType.LIGHT;
      let devStatus = "offline";
      let visible = true; // devices created before port_Show_N existed are shown
      let kind: PortKind | undefined;
      let geyserEndsAt: number | undefined;
      let autoOffSec: number | undefined;

      if (details) {
        visible = details[`port_Show_${i}`] !== false;
        kind = getPortKind(details, i);
        geyserEndsAt = getGeyserEndsAt(details, i);
        autoOffSec = getAutoOffSec(details, i);
        isOn = isOnValue(details[`Port_Status_${i}`]);
        const label = details[`label_Name_${i}`];
        if (label) name = label;
        type = getPortType(name, kind);
        devStatus = getDeviceStatus(details);
      }

      const trans = activeTransition(transitions[fullId]);
      if (trans) isOn = trans.targetOn;

      let timerValue: any = timerFromRecord(activeTimers[fullId]);
      const savedRaw = localStorage.getItem(`domus_adv_timer_${fullId}`);
      if (savedRaw) {
        try {
          const saved = JSON.parse(savedRaw);
          if (saved && saved.active) {
            timerValue = { ...(timerValue || { type: "off", time: "", active: true }), ...saved };
          }
        } catch (e) {}
      }

      devices.push({
        id: fullId,
        name,
        type,
        isOn,
        isTransitioning: trans ? true : undefined,
        timer: timerValue || undefined,
        deviceStatus: devStatus,
        visible,
        kind,
        geyserEndsAt,
        autoOffSec,
      });
    }
  });

  return {
    id: raw.roomId,
    name: raw.roomName,
    icon: getIconForRoomName(raw.roomName),
    devices,
    deviceList: controllers,
  };
}
