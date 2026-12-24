import { Dispatch, MutableRefObject, SetStateAction } from "react";
import { HomeState, Room, Device, PortKind } from "../../types";

// Outcome of setDevicesPower, counted per device
export interface PowerResult {
  changed: number; // switched successfully
  alreadyInState: number; // already on/off, nothing sent
  offline: number; // controller offline, nothing sent
  failed: number; // controller did not confirm the change
}

export interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  totalDevices: number;
}

export interface TimerDetails {
  onTime: string;
  offTime: string;
  fromDate: string;
  endDate: string;
  repeatWeekly: boolean;
  repeatOn: string[];
  active: boolean;
  durationMin?: number; // geyser schedules only
}

export interface TransitionEntry {
  timestamp: number;
  targetOn: boolean;
}

// State + refs owned by HomeProvider and handed to every hook
export interface HomeShared {
  state: HomeState;
  setState: Dispatch<SetStateAction<HomeState>>;
  setLoading: Dispatch<SetStateAction<boolean>>;
  setIsRestoring: Dispatch<SetStateAction<boolean>>;
  roomsRef: MutableRefObject<Room[]>;
  transitioningRef: MutableRefObject<Record<string, TransitionEntry>>;
  mockDataRef: MutableRefObject<Record<string, Room[]>>;
}

export interface HomeContextType {
  state: HomeState;
  loading: boolean;
  isRestoring: boolean;
  isOnline: boolean;
  recheckConnection: () => Promise<boolean>; // "Try again" on the no-internet screen
  login: (
    email: string,
    password: string,
  ) => Promise<{ forcePasswordChange: boolean; role: string }>;
  changeInitialPassword: (email: string, oldPass: string, newPass: string) => Promise<void>;
  logout: () => void;
  toggleDevice: (deviceId: string) => void;
  updateDevice: (deviceId: string, updates: Partial<Device>) => Promise<void>;
  setTimer: (deviceId: string, timerDetails: TimerDetails) => Promise<void>;
  deleteTimer: (deviceId: string, currentTimer?: any) => Promise<void>;
  startGeyserTimer: (deviceId: string, minutes: number) => Promise<void>;
  setPortTimer: (deviceId: string, seconds: number) => Promise<void>;
  toggleRoomPower: (roomId: string, targetState: boolean) => void;
  setDevicesPower: (deviceIds: string[], on: boolean) => Promise<PowerResult>;
  updateProfile: (firstName: string, lastName: string) => Promise<void>;
  updateRoomName: (roomId: string, newName: string) => Promise<void>;

  // Admin
  adminCreateUser: (email: string) => Promise<void>;
  adminCreateRoom: (email: string, roomName: string) => Promise<void>;
  adminDeleteRoom: (email: string, roomId: string) => Promise<void>;
  adminAddDevice: (email: string, roomId: string, deviceId: string) => Promise<void>;
  adminRemoveDevice: (email: string, roomId: string, deviceId: string) => Promise<void>;
  adminUpdateRoomName: (email: string, roomId: string, newName: string) => Promise<void>;
  adminResetPassword: (email: string) => Promise<void>;
  adminSetUserStatus: (email: string, status: "ACTIVE" | "INACTIVE") => Promise<void>;
  adminSetPortVisibility: (controllerId: string, portNumber: number, show: boolean) => Promise<void>;
  adminSetPortKind: (controllerId: string, portNumber: number, kind: PortKind | null) => Promise<void>;
  getAdminStats: () => Promise<AdminStats>;
  getAdminList: (type: string) => Promise<any[]>;
  deleteAdminUser: (email: string) => Promise<void>;
  deleteAdminDevice: (deviceId: string) => Promise<void>;
  fetchUserRooms: (email: string, disableLoader?: boolean) => Promise<Room[]>;
}
