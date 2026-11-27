import React, {
  createContext,
  useContext,
  useState,
  ReactNode,
  useEffect,
  useCallback,
} from "react";
import { HomeState, Room, Device, DeviceType } from "../types";
import { CONFIG } from "../config";
import { collection, onSnapshot, query, getDocs, where, deleteDoc } from "firebase/firestore";
import { db, auth } from "../firebase";
import toast from 'react-hot-toast';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Outcome of setDevicesPower, counted per device
export interface PowerResult {
  changed: number;        // switched successfully
  alreadyInState: number; // already on/off, nothing sent
  offline: number;        // controller offline, nothing sent
  failed: number;         // controller did not confirm the change
}

interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  totalDevices: number;
}

interface HomeContextType {
  state: HomeState;
  loading: boolean;
  isRestoring: boolean;
  login: (
    email: string,
    password: string,
  ) => Promise<{ forcePasswordChange: boolean; role: string }>;
  changeInitialPassword: (
    email: string,
    oldPass: string,
    newPass: string,
  ) => Promise<void>;
  logout: () => void;
  toggleDevice: (deviceId: string) => void;
  updateDevice: (deviceId: string, updates: Partial<Device>) => Promise<void>;
  setTimer: (
    deviceId: string,
    timerDetails: {
      onTime: string;
      offTime: string;
      fromDate: string;
      endDate: string;
      repeatWeekly: boolean;
      repeatOn: string[];
      active: boolean;
    }
  ) => Promise<void>;
  deleteTimer: (deviceId: string, currentTimer?: any) => Promise<void>;
  toggleRoomPower: (roomId: string, targetState: boolean) => void;
  setDevicesPower: (deviceIds: string[], on: boolean) => Promise<PowerResult>;
  updateProfile: (firstName: string, lastName: string) => Promise<void>;
  updateRoomName: (roomId: string, newName: string) => Promise<void>;

  // Admin Functions
  adminCreateUser: (email: string) => Promise<void>;
  adminCreateRoom: (email: string, roomName: string) => Promise<void>;
  adminDeleteRoom: (email: string, roomId: string) => Promise<void>;
  adminAddDevice: (
    email: string,
    roomId: string,
    deviceId: string,
  ) => Promise<void>;
  adminRemoveDevice: (
    email: string,
    roomId: string,
    deviceId: string,
  ) => Promise<void>;
  adminUpdateRoomName: (
    email: string,
    roomId: string,
    newName: string,
  ) => Promise<void>;
  adminResetPassword: (email: string) => Promise<void>;
  adminSetUserStatus: (email: string, status: "ACTIVE" | "INACTIVE") => Promise<void>;
  adminSetPortVisibility: (controllerId: string, portNumber: number, show: boolean) => Promise<void>;
  getAdminStats: () => Promise<AdminStats>;
  getAdminList: (type: string) => Promise<any[]>;
  deleteAdminUser: (email: string) => Promise<void>;
  deleteAdminDevice: (deviceId: string) => Promise<void>;
  fetchUserRooms: (email: string, disableLoader?: boolean) => Promise<Room[]>;
}

const HomeContext = createContext<HomeContextType | undefined>(undefined);

// Helper to determine icon based on room name
const getIconForRoomName = (name: string): string => {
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

// Helper to determine device type based on name
const getDeviceTypeFromName = (name: string): DeviceType => {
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



export const HomeProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const [state, setState] = useState<HomeState>({
    rooms: [],
    userName: "",
    email: "",
    isLoggedIn: false,
    role: "user",
  });
  const [loading, setLoading] = useState(false);
  const [isRestoring, setIsRestoring] = useState(true);

  // Mock Data Store for API Failover
  const mockDataRef = React.useRef<Record<string, Room[]>>({});

  // Fetch Type Master Data (Icons & Types)
  useEffect(() => {
    const fetchTypeMaster = async () => {
      // Try to load cached version first
      const cached = localStorage.getItem("domus_cached_typemaster");
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed.icons) {
            setState((prev) => ({
              ...prev,
              deviceIcons: parsed.icons,
              supportedTypes: parsed.type,
            }));
          }
        } catch (e) {
          console.warn("Error parsing cached typemaster:", e);
        }
      }

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s is plenty
        const res = await fetch(`${CONFIG.API_URL}/api/gettypemaster`, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": CONFIG.BACKEND_API_KEY,
          },
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          const data = await res.json();
          if (data.icons) {
            setState((prev) => ({
              ...prev,
              deviceIcons: data.icons,
              supportedTypes: data.type,
            }));
            localStorage.setItem("domus_cached_typemaster", JSON.stringify(data));
          }
        }
      } catch (err) {
        console.warn("Failed to fetch type master (or timed out):", err);
      }
    };

    fetchTypeMaster();
  }, []);

  const [activeControllerIds, setActiveControllerIds] = useState<string[]>([]);
  const roomsRef = React.useRef(state.rooms);
  const transitioningDevicesRef = React.useRef<Record<string, { timestamp: number; targetOn: boolean }>>({});

  useEffect(() => {
    roomsRef.current = state.rooms;
  }, [state.rooms]);

  useEffect(() => {
    if (!state.isLoggedIn) {
      setActiveControllerIds([]);
      return;
    }
    const ids = Array.from(new Set(state.rooms.flatMap(r => r.deviceList || [])));
    // Only update if the set of IDs changed
    const currentSorted = [...activeControllerIds].sort();
    const newSorted = [...ids].sort();
    if (JSON.stringify(newSorted) !== JSON.stringify(currentSorted)) {
      setActiveControllerIds(ids);
    }
  }, [state.isLoggedIn, state.rooms]);

  const refreshDevicesData = useCallback(async (deviceIds: string[]) => {
    if (deviceIds.length === 0) return;
    try {
      // 1. Fetch details from API
      const res = await fetch(`${CONFIG.API_URL}/api/getDeviceDetails`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({ deviceList: deviceIds }),
      });

      const activeTimers: Record<string, any> = {};

      // 2. Fetch active timers for these controllers from Firestore
      try {
        const idChunks = [];
        for (let i = 0; i < deviceIds.length; i += 30) {
          idChunks.push(deviceIds.slice(i, i + 30));
        }

        await Promise.all(idChunks.map(async (chunk) => {
          const q = query(
            collection(db, "scheduledPortChanges"),
            where("active", "==", true),
            where("deviceID", "in", chunk)
          );
          const querySnapshot = await getDocs(q);
          
          querySnapshot.forEach((doc) => {
            const data = doc.data();
            const portNumber = parseInt(data.Port_Number, 10);
            const fullDeviceId = `${data.deviceID}_${portNumber}`;
            const timeVal = data.fromDate && data.onTime ? `${data.fromDate} ${data.onTime}` : "";
            
            activeTimers[fullDeviceId] = {
              ...data,
              time: timeVal,
              onTime: data.onTime || "",
              offTime: data.offTime || "",
              fromDate: data.fromDate || "",
              endDate: data.endDate || "",
              repeatWeekly: data.repeatWeekly !== undefined ? data.repeatWeekly : false,
              repeatOn: data.repeatOn || []
            };
          });
        }));
      } catch (timerErr) {
        console.error("Failed to fetch timers during refresh:", timerErr);
      }

      if (res.ok) {
        const json = await res.json();
        if (json.data && Array.isArray(json.data.devices)) {
          setState(prev => {
            let hasChanged = false;
            const newRooms = prev.rooms.map(room => {
              let roomChanged = false;
              const newDevices = room.devices.map(device => {
                const deviceId = deviceIds.find(id => device.id.startsWith(id + "_"));
                if (deviceId) {
                  const deviceData = json.data.devices.find((d: any) => d.id === deviceId);
                  if (deviceData) {
                    const data = deviceData.values || deviceData;
                    const portIndex = device.id.split("_")[1];
                    const statusKey = `Port_Status_${portIndex}`;
                    const labelKey = `label_Name_${portIndex}`;
                    
                    const statusVal = data[statusKey];
                    const trans = transitioningDevicesRef.current[device.id];
                    const belongsToTransition = !!(trans && (Date.now() - trans.timestamp < 6000));
                    const deviceTransitioning = !!device.isTransitioning;
                    const newIsOn = belongsToTransition ? trans.targetOn : (statusVal === "1" || statusVal === 1 || statusVal === true || String(statusVal).toLowerCase() === "on");
                    const newName = data[labelKey] || device.name;
                    
                    let newType = device.type;
                    if (data[labelKey]) {
                       newType = getDeviceTypeFromName(newName);
                    }

                    const devStatus = deviceData.device_status || deviceData.device_Status || "offline";
                    const newVisible = data[`port_Show_${portIndex}`] !== false;

                    const activeTimer = activeTimers[device.id];
                    let timerValue: any = activeTimer ? {
                      type: activeTimer.change_to === "1" ? "on" as const : "off" as const,
                      time: activeTimer.time,
                      active: true,
                      onTime: activeTimer.onTime || "",
                      offTime: activeTimer.offTime || "",
                      fromDate: activeTimer.fromDate || "",
                      endDate: activeTimer.endDate || "",
                      repeatWeekly: activeTimer.repeatWeekly !== undefined ? activeTimer.repeatWeekly : false,
                      repeatOn: activeTimer.repeatOn || [],
                    } : undefined;

                    const timerChanged = JSON.stringify(device.timer) !== JSON.stringify(timerValue);

                    if (
                      device.isOn !== newIsOn || 
                      device.name !== newName || 
                      device.type !== newType || 
                      deviceTransitioning !== belongsToTransition ||
                      device.deviceStatus !== devStatus ||
                      device.visible !== newVisible ||
                      timerChanged
                    ) {
                      roomChanged = true;
                      return { 
                        ...device, 
                        isOn: newIsOn, 
                        name: newName, 
                        type: newType, 
                        isTransitioning: belongsToTransition || undefined,
                        deviceStatus: devStatus,
                        visible: newVisible,
                        timer: timerValue
                      };
                    }
                  }
                }
                return device;
              });

              if (roomChanged) {
                hasChanged = true;
                return { ...room, devices: newDevices };
              }
              return room;
            });

            if (!hasChanged) return prev;
            return { ...prev, rooms: newRooms };
          });
        }
      }
    } catch (e) {
      console.error(`Failed to refresh devices ${deviceIds.join(",")} from API`, e);
    }
  }, []);

  const refreshDeviceData = useCallback(async (deviceId: string) => {
    return refreshDevicesData([deviceId]);
  }, [refreshDevicesData]);

  useEffect(() => {
    if (activeControllerIds.length === 0) return;

    // Fetch device details once for the active controllers
    refreshDevicesData(activeControllerIds);
  }, [activeControllerIds, refreshDevicesData]);

  // Whether the most recent room fetch reached the server (an empty list is a valid answer)
  const lastRoomsFetchOkRef = React.useRef(false);

  const fetchRoomsForUser = useCallback(async (
    email: string,
    disableLoader: boolean = false,
  ): Promise<Room[]> => {
    // Always fetch from API to ensure fresh data
    console.log("Fetching rooms from API for:", email);
    if (!disableLoader) setLoading(true);

    let apiRooms: Room[] = [];
    let fetchSuccessful = false;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000); // 30s timeout for fetching rooms

    try {
      const roomsRes = await fetch(
        `${CONFIG.API_URL}/api/getrooms?emailId=${encodeURIComponent(email)}`,
        {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": CONFIG.BACKEND_API_KEY,
          },
          signal: controller.signal,
        },
      );

      clearTimeout(timeoutId);

      if (roomsRes.ok) {
        fetchSuccessful = true;
        const roomsJson = await roomsRes.json();
        const rawRooms = roomsJson.data || [];

        if (Array.isArray(rawRooms)) {
          // Collect all device IDs to fetch details
          const allDeviceIds = rawRooms.flatMap((r: any) => r.deviceList || []);
          const uniqueDeviceIds = Array.from(new Set(allDeviceIds));

          const deviceDetailsMap: Record<string, any> = {};
          const activeTimers: Record<string, any> = {};
          if (uniqueDeviceIds.length > 0) {
            try {
              // Chunk uniqueDeviceIds if > 30 for Firestore 'in' query
              const idChunks = [];
              for (let i = 0; i < uniqueDeviceIds.length; i += 30) {
                idChunks.push(uniqueDeviceIds.slice(i, i + 30));
              }

              // Run details fetch and Firestore timers fetch in parallel
              await Promise.all([
                // 1. Fetch details
                (async () => {
                  try {
                    const detailsRes = await fetch(`${CONFIG.API_URL}/api/getDeviceDetails`, {
                      method: "POST",
                      headers: {
                        "Content-Type": "application/json",
                        "x-api-key": CONFIG.BACKEND_API_KEY,
                      },
                      body: JSON.stringify({ deviceList: uniqueDeviceIds }),
                    });

                    if (detailsRes.ok) {
                      const detailsJson = await detailsRes.json();
                      if (detailsJson.data && Array.isArray(detailsJson.data.devices)) {
                        detailsJson.data.devices.forEach((d: any) => {
                          deviceDetailsMap[d.id] = d;
                        });
                      }
                    }
                  } catch (err) {
                    console.error("Failed to fetch device details initially:", err);
                  }
                })(),

                // 2. Fetch timers for all chunks in parallel
                (async () => {
                  try {
                    await Promise.all(idChunks.map(async (chunk) => {
                      const q = query(
                        collection(db, "scheduledPortChanges"),
                        where("active", "==", true),
                        where("deviceID", "in", chunk)
                      );
                      const querySnapshot = await getDocs(q);
                      
                      querySnapshot.forEach((doc) => {
                        const data = doc.data();
                        const portNumber = parseInt(data.Port_Number, 10);
                        const fullDeviceId = `${data.deviceID}_${portNumber}`;
                        const timeVal = data.fromDate && data.onTime ? `${data.fromDate} ${data.onTime}` : "";
                        
                        activeTimers[fullDeviceId] = {
                          ...data,
                          time: timeVal,
                          onTime: data.onTime || "",
                          offTime: data.offTime || "",
                          fromDate: data.fromDate || "",
                          endDate: data.endDate || "",
                          repeatWeekly: data.repeatWeekly !== undefined ? data.repeatWeekly : false,
                          repeatOn: data.repeatOn || []
                        };
                      });
                    }));
                  } catch (timerErr) {
                    console.error("Failed to fetch timers parallelly:", timerErr);
                  }
                })()
              ]);
            } catch (err) {
              console.error("Failed parallel fetching of device data/timers:", err);
            }
          }

          // Construct Rooms with Devices
          apiRooms = rawRooms.map((r: any) => {
            const roomDevices: Device[] = [];

            // Ensure unique device list to avoid duplicates causing 8 devices instead of 6
            const uniqueControllers = Array.from(new Set(r.deviceList || [])) as string[];

            uniqueControllers.forEach((controllerId: string) => {
              const details = deviceDetailsMap[controllerId];
              // Strictly 6 ports per controller
              for (let i = 0; i < 6; i++) {
                const fullDeviceId = `${controllerId}_${i}`;
                const activeTimer = activeTimers[fullDeviceId];

                // Get status and name from details if available
                let isOn = false;
                let name = `Port ${i + 1}`;
                let type = DeviceType.LIGHT;
                let devStatus = "offline";
                let visible = true; // devices created before port_Show_N existed are shown

                if (details) {
                  visible = details[`port_Show_${i}`] !== false;
                  const statusKey = `Port_Status_${i}`;
                  const labelKey = `label_Name_${i}`;
                  const statusVal = details[statusKey];
                  isOn = statusVal === "1" || statusVal === 1 || String(statusVal).toLowerCase() === "on";
                  if (details[labelKey]) {
                    name = details[labelKey];
                    type = getDeviceTypeFromName(name);
                  }
                  devStatus = details.device_status || details.device_Status || "offline";
                }

                const trans = transitioningDevicesRef.current[fullDeviceId];
                const isTransitioning = trans && (Date.now() - trans.timestamp < 6000);
                if (isTransitioning) {
                  isOn = trans.targetOn;
                }

                const savedTimerRaw = localStorage.getItem(`domus_adv_timer_${fullDeviceId}`);
                let timerValue: any = activeTimer ? {
                  type: activeTimer.change_to === "1" ? 'on' : 'off',
                  time: activeTimer.time,
                  active: true as boolean,
                  onTime: activeTimer.onTime || "",
                  offTime: activeTimer.offTime || "",
                  fromDate: activeTimer.fromDate || "",
                  endDate: activeTimer.endDate || "",
                  repeatWeekly: activeTimer.repeatWeekly !== undefined ? activeTimer.repeatWeekly : false,
                  repeatOn: activeTimer.repeatOn || [],
                } : undefined;

                if (savedTimerRaw) {
                  try {
                    const savedTimer = JSON.parse(savedTimerRaw);
                    if (savedTimer && savedTimer.active) {
                      timerValue = {
                        ...(timerValue || { type: 'off', time: '', active: true }),
                        ...savedTimer
                      };
                    }
                  } catch (e) {}
                }

                roomDevices.push({
                  id: fullDeviceId,
                  name: name,
                  type: type,
                  isOn: isOn,
                  isTransitioning: isTransitioning || undefined,
                  timer: timerValue || undefined,
                  deviceStatus: devStatus,
                  visible,
                });
              }
            });

            return {
              id: r.roomId,
              name: r.roomName,
              icon: getIconForRoomName(r.roomName),
              devices: roomDevices,
              deviceList: uniqueControllers,
            };
          });
        }
      }
    } catch (apiError) {
      console.warn(
        "Failed to fetch rooms/devices from API (or timeout):",
        apiError,
      );
    } finally {
      clearTimeout(timeoutId);
      if (!disableLoader) setLoading(false);
    }

    // Return API data if available, otherwise check mock data
    if (fetchSuccessful) {
      mockDataRef.current[email] = apiRooms;
      try {
        localStorage.setItem(`domus_cached_rooms_${email}`, JSON.stringify(apiRooms));
      } catch (e) {
        console.warn("Failed to cache rooms locally:", e);
      }
      
      // If this is the current logged in user, update the global state to refresh UI
      // Use equality check to avoid infinite re-renders
      setState(prev => {
        if (email === prev.email) {
            const currentRoomsJson = JSON.stringify(prev.rooms);
            const newRoomsJson = JSON.stringify(apiRooms);
            if (currentRoomsJson === newRoomsJson) return prev;
            return {
              ...prev,
              rooms: apiRooms
            };
        }
        return prev;
      });
      
      lastRoomsFetchOkRef.current = true;
      return apiRooms;
    }
    lastRoomsFetchOkRef.current = false;
    return mockDataRef.current[email] || [];
  }, [state.email]); // No longer depends on mockData as it uses mockDataRef

  const initializeUserSession = useCallback(async (
    email: string,
    role: "user" | "admin" = "user",
  ) => {
    // Default: Extract username from email
    let displayName = email.split("@")[0];
    displayName = displayName.charAt(0).toUpperCase() + displayName.slice(1);

    // Try to load cached user details and rooms first for absolute instant startup
    const cachedName = localStorage.getItem(`domus_cached_username_${email}`);
    const cachedRoomsRaw = localStorage.getItem(`domus_cached_rooms_${email}`);
    
    let hasLoadedFromCache = false;
    let initialRooms: Room[] = [];
    let initialName = displayName;

    if (cachedName && cachedName.trim() !== "") {
      initialName = cachedName;
    }

    if (role === "user") {
      if (cachedRoomsRaw) {
        try {
          const parsed = JSON.parse(cachedRoomsRaw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            initialRooms = parsed;
            hasLoadedFromCache = true;
          }
        } catch (e) {
          console.warn("Failed to parse cached rooms:", e);
        }
      }
    } else {
      hasLoadedFromCache = true;
    }

    // Set state immediately and skip the spinner if we loaded it from device storage!
    if (hasLoadedFromCache) {
      setState((prev) => ({
        ...prev,
        userName: initialName,
        email: email,
        isLoggedIn: true,
        role: role,
        rooms: initialRooms,
      }));
      setIsRestoring(false);
    }

    // Now, run both background server sync / validations in parallel!
    const fetchPromises: Promise<any>[] = [];
    let freshDisplayName = initialName;
    let freshRooms: Room[] = [];
    let accountDisabled = false;

    // Promise 1: Fetch account details
    const accountPromise = (async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);
        const accRes = await fetch(
          `${CONFIG.API_URL}/api/getaccount?emailId=${encodeURIComponent(email)}`,
          {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": CONFIG.BACKEND_API_KEY,
            },
            signal: controller.signal,
          }
        );
        clearTimeout(timeoutId);
        if (accRes.ok) {
          const accData = await accRes.json();
          if (accData.data) {
            // An admin may have deactivated this account since the last login
            if (accData.data.status && accData.data.status !== "ACTIVE") {
              accountDisabled = true;
            }
            const { firstName, lastName } = accData.data;
            if (firstName && firstName.trim() !== "") {
              freshDisplayName = firstName + (lastName ? ` ${lastName}` : "");
              localStorage.setItem(`domus_cached_username_${email}`, freshDisplayName);
            }
          }
        }
      } catch (e) {
        console.warn("Parallel session sync account failed:", e);
      }
    })();
    fetchPromises.push(accountPromise);

    // Promise 2: Fetch rooms
    let roomsFetchOk = false;
    if (role === "user") {
      const roomsPromise = (async () => {
        freshRooms = await fetchRoomsForUser(email, true);
        roomsFetchOk = lastRoomsFetchOkRef.current;
      })();
      fetchPromises.push(roomsPromise);
    }

    await Promise.all(fetchPromises);

    if (accountDisabled) {
      localStorage.removeItem("domus_user_email");
      localStorage.removeItem("domus_user_role");
      localStorage.removeItem(`domus_cached_rooms_${email}`);
      localStorage.removeItem(`domus_cached_username_${email}`);
      setState({ rooms: [], userName: "", email: "", isLoggedIn: false, role: "user" });
      toast.error("This account is inactive. Contact your administrator.");
      return;
    }

    // No placeholder rooms: a user with no rooms sees the "No device found" message.
    // If the server answered, its list wins (even when empty, e.g. rooms were deleted);
    // if it could not be reached, keep the cached rooms already on screen.
    if (role === "user" && !roomsFetchOk) {
      toast.error("Couldn't load your rooms. Check your connection and tap refresh.", { id: "rooms-load" });
    }

    // Update global state with the latest synced information
    setState((prev) => {
      const nameChanged = prev.userName !== freshDisplayName;
      const roomsChanged = role === "user" && roomsFetchOk ? JSON.stringify(prev.rooms) !== JSON.stringify(freshRooms) : false;
      const loginOrRoleChanged = !prev.isLoggedIn || prev.role !== role || prev.email !== email;

      if (!nameChanged && !roomsChanged && !loginOrRoleChanged) {
        return prev;
      }

      return {
        ...prev,
        userName: freshDisplayName,
        email: email,
        isLoggedIn: true,
        role: role,
        rooms: role === "user" ? (roomsFetchOk ? freshRooms : prev.rooms) : [],
      };
    });
  }, [fetchRoomsForUser]);

  useEffect(() => {
    const restoreSession = async () => {
      try {
        const storedEmail = localStorage.getItem("domus_user_email");
        const storedRole = localStorage.getItem("domus_user_role") as
          | "user"
          | "admin"
          | null;
        if (storedEmail) {
          await initializeUserSession(storedEmail, storedRole || "user");
        }
      } catch (err) {
        console.error("Session restoration failed:", err);
      } finally {
        setIsRestoring(false);
      }
    };
    restoreSession();
  }, [initializeUserSession]); // initializeUserSession is defined before this and is stable or uses state appropriately

  const login = async (
    email: string,
    password: string,
  ): Promise<{ forcePasswordChange: boolean; role: string }> => {
    setLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const loginResponse = await fetch(`${CONFIG.API_URL}/api/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({ emailId: email, password }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!loginResponse.ok) {
        const errorText = await loginResponse.text();
        let errorMessage = `Authentication failed: ${loginResponse.status}`;
        try {
          const errorData = JSON.parse(errorText);
          if (errorData.message) errorMessage = errorData.message;
        } catch (e) {}
        throw new Error(errorMessage);
      }

      const { data } = await loginResponse.json();
      const role =
        data.role && data.role.toLowerCase() === "admin" ? "admin" : "user";

      if (data && data.forcePasswordChange) {
        return { forcePasswordChange: true, role };
      }

      await initializeUserSession(email, role);
      localStorage.setItem("domus_user_email", email);
      localStorage.setItem("domus_user_role", role);

      return { forcePasswordChange: false, role };
    } catch (err) {
      console.error("Login process error:", err);
      let errorMessage = "Network error";
      if (err instanceof Error) {
        errorMessage =
          err.name === "AbortError" ? "Request timed out." : err.message;
      }
      console.error(`Login failed: ${errorMessage}`);
      throw err;
    } finally {
      clearTimeout(timeoutId);
      setLoading(false);
    }
  };

  const changeInitialPassword = async (
    email: string,
    oldPass: string,
    newPass: string,
  ) => {
    setLoading(true);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      const response = await fetch(`${CONFIG.API_URL}/api/changepassword`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({
          emailId: email,
          oldPassword: oldPass,
          newPassword: newPass,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) throw new Error("Failed to update password");

      // Re-login to set session, assume role doesn't change on password change
      const currentRole = state.role || "user";
      await initializeUserSession(email, currentRole);
      localStorage.setItem("domus_user_email", email);
      localStorage.setItem("domus_user_role", currentRole);
    } catch (err) {
      console.error("Failed to change password", err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    localStorage.removeItem("domus_user_email");
    localStorage.removeItem("domus_user_role");
    setState({
      rooms: [],
      userName: "",
      email: "",
      isLoggedIn: false,
      role: "user",
    });
  };

  // ... Device control functions ...

  const sendPortChange = async (payload: any) => {
    const res = await fetch(`${CONFIG.API_URL}/api/portchange`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": CONFIG.BACKEND_API_KEY,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`Server returned status ${res.status}`);
    }
    // { statusMessage, deviceResponse: { [controllerId]: { status: "Success" | "Failed", ... } } }
    return res.json().catch(() => ({}));
  };

  const toggleDevice = useCallback(async (deviceId: string) => {
    let targetDevice: Device | undefined;
    let newIsOn = false;

    roomsRef.current.forEach((r) => {
      const d = r.devices.find((dev) => dev.id === deviceId);
      if (d) {
        targetDevice = d;
        newIsOn = !d.isOn;
      }
    });

    if (!targetDevice) return;

    // Set lock timestamp and target values
    transitioningDevicesRef.current[deviceId] = { timestamp: Date.now(), targetOn: newIsOn };

    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((room) => ({
        ...room,
        devices: room.devices.map((dev) =>
          dev.id === deviceId ? { ...dev, isOn: newIsOn, isTransitioning: true } : dev,
        ),
      })),
    }));

    const [controllerId] = deviceId.split("_");
    const controllerPayload: Record<string, string> = {};

    roomsRef.current.forEach((r) => {
      r.devices.forEach((d) => {
        if (d.id.startsWith(controllerId + "_")) {
          const pIdx = d.id.split("_")[1];
          const val = (d.id === deviceId ? newIsOn : d.isOn) ? "1" : "0";
          controllerPayload[`Port_Status_${pIdx}`] = val;
        }
      });
    });

    try {
      await sendPortChange({ [controllerId]: controllerPayload });
      
      // Refresh full device data from API to ensure sync
      await refreshDeviceData(controllerId);

      // Successfully complete transitioning state
      delete transitioningDevicesRef.current[deviceId];
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((room) => ({
          ...room,
          devices: room.devices.map((dev) =>
            dev.id === deviceId ? { ...dev, isTransitioning: undefined } : dev,
          ),
        })),
      }));
    } catch (e) {
      console.error("Failed to toggle device state", e);
      // If it fails, revert back to original state and notify user
      delete transitioningDevicesRef.current[deviceId];
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((room) => ({
          ...room,
          devices: room.devices.map((dev) =>
            dev.id === deviceId ? { ...dev, isOn: !newIsOn, isTransitioning: undefined } : dev,
          ),
        })),
      }));
      toast.error(`Failed to change device state. ${e instanceof Error ? e.message : 'Error'}`);
    }
  }, [refreshDeviceData]);

  const updateDevice = useCallback(async (deviceId: string, updates: Partial<Device>) => {
    setState((prev) => {
      let changed = false;
      const newRooms = prev.rooms.map((room) => {
        let roomChanged = false;
        const newDevices = room.devices.map((dev) => {
          if (dev.id === deviceId) {
            const hasChanged = Object.keys(updates).some((key) => {
              const k = key as keyof Device;
              if (k === 'timer' && dev[k] && updates[k]) {
                return JSON.stringify(dev[k]) !== JSON.stringify(updates[k]);
              }
              return dev[k] !== updates[k];
            });
            if (hasChanged) {
              roomChanged = true;
              return { ...dev, ...updates };
            }
          }
          return dev;
        });
        if (roomChanged) {
          changed = true;
          return { ...room, devices: newDevices };
        }
        return room;
      });
      if (!changed) return prev;
      return { ...prev, rooms: newRooms };
    });

    if (updates.name !== undefined || updates.type !== undefined) {
      let currentDevice: Device | undefined;
      for (const r of roomsRef.current) {
        const d = r.devices.find((dev) => dev.id === deviceId);
        if (d) {
          currentDevice = d;
          break;
        }
      }
      if (!currentDevice) return;

      const newName =
        updates.name !== undefined ? updates.name : currentDevice.name;
      const newTypeEnum =
        updates.type !== undefined ? updates.type : currentDevice.type;
      let apiType = "Other";
      if (state.supportedTypes && state.supportedTypes.length > 0) {
        const match = state.supportedTypes.find(
          (t) =>
            t.toLowerCase().replace(/ /g, "_") === newTypeEnum.toLowerCase(),
        );
        if (match) apiType = match;
        else
          apiType = newTypeEnum
            .split("_")
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(" ");
      } else {
        apiType = newTypeEnum
            .split("_")
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(" ");
      }

      const [controllerId, portIndexStr] = deviceId.split("_");
      const portNumber = parseInt(portIndexStr, 10);

      try {
        await fetch(`${CONFIG.API_URL}/api/changeportname`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": CONFIG.BACKEND_API_KEY,
          },
          body: JSON.stringify({
            deviceId: controllerId,
            portNumber,
            newPortName: newName,
            portType: apiType,
          }),
        });
        
        // Refresh full device data from API to ensure sync
        await refreshDeviceData(controllerId);
      } catch (e) {
        console.error("API error", e);
      }
    }
  }, [state.supportedTypes, refreshDeviceData]);

  const setTimer = useCallback(async (
    deviceId: string,
    timerDetails: {
      onTime: string;
      offTime: string;
      fromDate: string;
      endDate: string;
      repeatWeekly: boolean;
      repeatOn: string[];
      active: boolean;
    }
  ) => {
    const [controllerId, portIndexStr] = deviceId.split("_");

    try {
      const res = await fetch(`${CONFIG.API_URL}/api/addTimer`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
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

      if (!res.ok) {
        throw new Error(`Failed to set timer: ${res.status}`);
      }

      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((room) => ({
          ...room,
          devices: room.devices.map((dev) =>
            dev.id === deviceId
              ? {
                  ...dev,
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
                }
              : dev
          ),
        })),
      }));

      toast.success(`Timer configured successfully!`);

      // Refresh UI from server after API call
      if (state.email) {
        await fetchRoomsForUser(state.email, true);
      }
    } catch (e) {
      console.error("Failed to set timer", e);
      toast.error("Failed to set timer");
      throw e;
    }
  }, [state.email, fetchRoomsForUser]);

  const deleteTimer = useCallback(async (deviceId: string, currentTimer?: any) => {
    const [controllerId, portIndexStr] = deviceId.split("_");
    
    try {
      // 1. Query Firestore for the scheduledPortChanges documents for this device and port
      const q = query(
        collection(db, "scheduledPortChanges"),
        where("deviceID", "==", controllerId),
        where("Port_Number", "==", portIndexStr)
      );
      const querySnapshot = await getDocs(q);
      
      let docsToDelete = querySnapshot.docs;
      if (currentTimer) {
        docsToDelete = querySnapshot.docs.filter(doc => {
          const data = doc.data();
          const matchOnTime = !currentTimer.onTime || data.onTime === currentTimer.onTime;
          const matchOffTime = !currentTimer.offTime || data.offTime === currentTimer.offTime;
          const matchFromDate = !currentTimer.fromDate || data.fromDate === currentTimer.fromDate;
          const matchEndDate = !currentTimer.endDate || data.endDate === currentTimer.endDate;
          const matchRepeatWeekly = currentTimer.repeatWeekly === undefined || data.repeatWeekly === currentTimer.repeatWeekly;
          return matchOnTime && matchOffTime && matchFromDate && matchEndDate && matchRepeatWeekly;
        });
      }

      const deletePromises = docsToDelete.map(doc => deleteDoc(doc.ref));
      await Promise.all(deletePromises);

      // Remove the locally saved configuration
      localStorage.removeItem(`domus_adv_timer_${deviceId}`);

      // 2. Optimistically update local state to clear device's timer
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((room) => ({
          ...room,
          devices: room.devices.map((dev) =>
            dev.id === deviceId
              ? {
                  ...dev,
                  timer: undefined,
                }
              : dev
          ),
        })),
      }));

      toast.success(`Timer cancelled successfully!`);

      // 3. Refresh UI / details from server
      await refreshDeviceData(controllerId);
    } catch (e) {
      console.error("Failed to cancel timer in backend/Firestore", e);
      toast.error("Failed to cancel timer");
      throw e;
    }
  }, [state.email, refreshDeviceData]);

  const toggleRoomPower = useCallback(async (roomId: string, targetState: boolean) => {
    const room = roomsRef.current.find((r) => r.id === roomId);
    if (!room) return;

    // Ports hidden from the user (port_Show_N = false) are never switched by "All on/off"
    const targetIds = new Set(room.devices.filter((d) => d.visible !== false).map((d) => d.id));
    const previousOn = new Map(room.devices.map((d) => [d.id, d.isOn]));

    const now = Date.now();
    room.devices.filter((d) => targetIds.has(d.id)).forEach((d) => {
      transitioningDevicesRef.current[d.id] = { timestamp: now, targetOn: targetState };
    });

    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              devices: r.devices.map((d) => (targetIds.has(d.id) ? { ...d, isOn: targetState, isTransitioning: true } : d)),
            }
          : r,
      ),
    }));
    const payload: Record<string, Record<string, string>> = {};
    roomsRef.current.forEach((r) => {
      r.devices.forEach((d) => {
        const [controllerId, portIndex] = d.id.split("_");
        const isControllerInTargetRoom = room.devices.some((rd) =>
          rd.id.startsWith(controllerId + "_"),
        );
        if (isControllerInTargetRoom) {
          if (!payload[controllerId]) payload[controllerId] = {};
          const isDeviceInTargetRoom = targetIds.has(d.id);
          const finalState = isDeviceInTargetRoom ? targetState : d.isOn;
          payload[controllerId][`Port_Status_${portIndex}`] = finalState
            ? "1"
            : "0";
        }
      });
    });

    try {
      await sendPortChange(payload);
      
      // Refresh UI from server after API call
      if (state.email) {
        await fetchRoomsForUser(state.email, true);
      }

      // Successfully finished transitioning, remove loaders
      room.devices.forEach((d) => {
        delete transitioningDevicesRef.current[d.id];
      });
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId
            ? {
                ...r,
                devices: r.devices.map((d) => ({ ...d, isTransitioning: undefined })),
              }
            : r,
        ),
      }));
    } catch (e) {
      console.error("Failed to toggle room power state", e);
      // Remove loaders and revert back to original state
      room.devices.forEach((d) => {
        delete transitioningDevicesRef.current[d.id];
      });
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === roomId
            ? {
                ...r,
                devices: r.devices.map((d) => (targetIds.has(d.id) ? { ...d, isOn: previousOn.get(d.id) ?? d.isOn, isTransitioning: undefined } : d)),
              }
            : r,
        ),
      }));
      toast.error(`Failed to change room power state. ${e instanceof Error ? e.message : 'Error'}`);
    }
  }, [state.email, fetchRoomsForUser]);

  // Switches a set of ports on or off (used by voice commands).
  // Sends one request with only the ports that change, grouped by controller,
  // skips offline controllers, and only keeps changes the controller confirmed.
  const setDevicesPower = useCallback(async (deviceIds: string[], on: boolean): Promise<PowerResult> => {
    const result: PowerResult = { changed: 0, alreadyInState: 0, offline: 0, failed: 0 };
    const wanted = new Set(deviceIds);
    const toChange: Device[] = [];

    roomsRef.current.forEach((r) => r.devices.forEach((d) => {
      if (!wanted.has(d.id)) return;
      wanted.delete(d.id); // a device listed in two rooms counts once
      if (String(d.deviceStatus || '').toLowerCase() === 'offline') result.offline++;
      else if (d.isOn === on) result.alreadyInState++;
      else toChange.push(d);
    }));
    if (toChange.length === 0) return result;

    const payload: Record<string, Record<string, string>> = {};
    toChange.forEach((d) => {
      const [controllerId, portIndex] = d.id.split('_');
      (payload[controllerId] ||= {})[`Port_Status_${portIndex}`] = on ? '1' : '0';
    });

    const ids = new Set(toChange.map((d) => d.id));
    const now = Date.now();
    ids.forEach((id) => { transitioningDevicesRef.current[id] = { timestamp: now, targetOn: on }; });
    const applyState = (shouldApply: (id: string) => boolean, isOn: (id: string) => boolean) =>
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((room) => ({
          ...room,
          devices: room.devices.map((dev) =>
            shouldApply(dev.id) ? { ...dev, isOn: isOn(dev.id), isTransitioning: undefined } : dev),
        })),
      }));

    // optimistic update
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((room) => ({
        ...room,
        devices: room.devices.map((dev) => (ids.has(dev.id) ? { ...dev, isOn: on, isTransitioning: true } : dev)),
      })),
    }));

    let confirmed = new Set<string>();
    try {
      const response = await sendPortChange(payload);
      const perController = (response && response.deviceResponse) || {};
      confirmed = new Set(Object.keys(payload).filter((c) => perController[c]?.status === 'Success'));
    } catch (e) {
      console.error('Failed to change devices', e);
    }

    toChange.forEach((d) => {
      if (confirmed.has(d.id.split('_')[0])) result.changed++;
      else result.failed++;
    });

    ids.forEach((id) => { delete transitioningDevicesRef.current[id]; });
    // keep confirmed changes, revert the rest to what they were
    applyState((id) => ids.has(id), (id) => (confirmed.has(id.split('_')[0]) ? on : !on));
    refreshDevicesData(Object.keys(payload));

    return result;
  }, [refreshDevicesData]);

  const updateProfile = useCallback(async (firstName: string, lastName: string) => {
    setLoading(true);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      const res = await fetch(`${CONFIG.API_URL}/api/updateaccount`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({ emailId: state.email, firstName, lastName }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const fullName = `${firstName} ${lastName}`.trim();
        setState((prev) => ({ ...prev, userName: fullName }));
      } else {
        throw new Error("API Error");
      }
    } catch (err) {
      console.error("Update profile error", err);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [state.email]);

  const updateRoomName = useCallback(async (roomId: string, newName: string) => {
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((room) =>
        room.id === roomId ? { ...room, name: newName } : room,
      ),
    }));
    try {
      await fetch(`${CONFIG.API_URL}/api/updateroomname`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({
          emailId: state.email,
          roomId: roomId,
          newRoomName: newName,
        }),
      });
    } catch (e) {
      console.error("API Error", e);
    }
  }, [state.email]);

  // --- ADMIN FUNCTIONS ---

  const adminCreateUser = async (email: string) => {
    setLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const res = await fetch(`${CONFIG.API_URL}/api/createUser`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({ emailId: email }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const txt = await res.text();
        let errorMessage = `Failed to create user: ${res.status}`;
        try {
          const errorJson = JSON.parse(txt);
          if (errorJson.message) errorMessage = errorJson.message;
        } catch (e) {}
        throw new Error(errorMessage);
      }

      const data = await res.json();
      console.log("User created:", data);

      // Update mock data just in case it's used elsewhere for immediate feedback,
      // though we should rely on fetching the list again.
      if (!mockDataRef.current[email]) {
        mockDataRef.current[email] = [];
      }
    } catch (e) {
      console.error("API Error", e);
      throw e;
    } finally {
      setLoading(false);
    }
  };

  const adminCreateRoom = async (email: string, roomName: string) => {
    setLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const res = await fetch(`${CONFIG.API_URL}/api/createroom`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({ emailId: email, roomName: roomName }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const txt = await res.text();
        let errorMessage = `Failed to create room: ${res.status}`;
        try {
          const errorJson = JSON.parse(txt);
          if (errorJson.message) errorMessage = errorJson.message;
          if (errorJson.statusMessage) errorMessage = errorJson.statusMessage;
        } catch (e) {}
        throw new Error(errorMessage);
      }

      const data = await res.json();
      console.log("Room created:", data);

      const newRoomData = data.newRoom;
      const newRoomId = newRoomData?.roomId || `room_${Date.now()}`;
      const newRoomName = newRoomData?.roomName || roomName;

      // Update mock data for immediate feedback if needed
      const userRooms = mockDataRef.current[email] || [];
      // Check if room already exists in mock
      if (!userRooms.some((r) => String(r.id) === String(newRoomId))) {
        const newRoom: Room = {
          id: newRoomId,
          name: newRoomName,
          icon: getIconForRoomName(newRoomName),
          devices: [],
          deviceList: [], // Initializing with empty deviceList
        };
        mockDataRef.current[email] = [...userRooms, newRoom];
      }
    } catch (e) {
      console.error("API Error", e);
      throw e;
    } finally {
      setLoading(false);
    }
  };

  const adminDeleteRoom = async (email: string, roomId: string) => {
    setLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const res = await fetch(`${CONFIG.API_URL}/api/deleteroom`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({ emailId: email, roomId }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const txt = await res.text();
        let errorMessage = `Failed to delete room: ${res.status}`;
        try {
          const errorJson = JSON.parse(txt);
          if (errorJson.message) errorMessage = errorJson.message;
        } catch (e) {}
        throw new Error(errorMessage);
      }

      console.log("Room deleted successfully");

      // Update mock data
      const userRooms = mockDataRef.current[email] || [];
      mockDataRef.current[email] = userRooms.filter((r) => String(r.id) !== String(roomId));
    } catch (e) {
      console.error("API Error", e);
      throw e;
    } finally {
      setLoading(false);
    }
  };

  const adminAddDevice = async (
    email: string,
    roomId: string,
    deviceId: string,
  ) => {
    setLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const res = await fetch(`${CONFIG.API_URL}/api/adddevicetouser`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({ emailId: email, roomId, deviceId }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const txt = await res.text();
        let errorMessage = `Failed to add device: ${res.status}`;
        try {
          const errorJson = JSON.parse(txt);
          if (errorJson.message) errorMessage = errorJson.message;
        } catch (e) {}
        throw new Error(errorMessage);
      }

      const data = await res.json();
      console.log("Device added:", data);

      // Fetch the newly added device details
      let newDeviceDetails: Device[] = [];
      try {
        const devController = new AbortController();
        const devTimeout = setTimeout(() => devController.abort(), 30000);
        const detailsRes = await fetch(`${CONFIG.API_URL}/api/getDeviceDetails`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": CONFIG.BACKEND_API_KEY,
          },
          body: JSON.stringify({ deviceList: [deviceId] }),
          signal: devController.signal,
        });
        clearTimeout(devTimeout);

        if (detailsRes.ok) {
          const detailsJson = await detailsRes.json();
          if (detailsJson.data && Array.isArray(detailsJson.data.devices)) {
            const details = detailsJson.data.devices[0];
            if (details) {
              for (let i = 0; i < 6; i++) {
                const labelKey = `label_Name_${i}`;
                const statusKey = `Port_Status_${i}`;

                if (details[labelKey] !== undefined) {
                  const name = details[labelKey] || `Device ${i + 1}`;
                  const statusVal = details[statusKey];
                  const isOn =
                    statusVal === "1" || statusVal === 1 || statusVal === true;

                  let type = DeviceType.LIGHT;
                  const n = name.toLowerCase();
                  if (n.includes("fan")) type = DeviceType.FAN;
                  else if (n.includes("tv")) type = DeviceType.TV;
                  else if (n.includes("ac")) type = DeviceType.AC;
                  else if (
                    n.includes("heater") ||
                    n.includes("geyser") ||
                    n.includes("boiler")
                  )
                    type = DeviceType.HEATER;
                  else if (n.includes("pump")) type = DeviceType.WATER_PUMP;
                  else if (n.includes("plug") || n.includes("socket"))
                    type = DeviceType.PLUG_POINT;
                  else if (n.includes("other")) type = DeviceType.OTHER;

                  newDeviceDetails.push({
                    id: `${deviceId}_${i}`,
                    name: name,
                    type: type,
                    isOn: isOn,
                    deviceStatus: details.device_status || details.device_Status || "offline",
                    visible: details[`port_Show_${i}`] !== false,
                  });
                }
              }
            }
          }
        }
      } catch (detailsErr) {
        console.error("Failed to fetch new device details:", detailsErr);
      }

      // Fallback if fetch fails or returns no ports
      if (newDeviceDetails.length === 0) {
        newDeviceDetails.push({
          id: deviceId,
          name: `Device ${deviceId.slice(-4)}`,
          type: DeviceType.LIGHT,
          isOn: false,
        });
      }

      // Update mock data
      const userRooms = mockDataRef.current[email] || [];
      mockDataRef.current[email] = userRooms.map((r) => {
        if (r.id === roomId) {
          return {
            ...r,
            devices: [...r.devices, ...newDeviceDetails],
            deviceList: [...(r.deviceList || []), deviceId],
          };
        }
        return r;
      });
    } catch (e) {
      console.error("API Error", e);
      throw e;
    } finally {
      setLoading(false);
    }
  };

  const adminRemoveDevice = async (
    email: string,
    roomId: string,
    deviceId: string,
  ) => {
    setLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const res = await fetch(`${CONFIG.API_URL}/api/deletedevice`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({ emailID: email, deviceID: deviceId, roomID: roomId }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const txt = await res.text();
        let errorMessage = `Failed to remove device: ${res.status}`;
        try {
          const errorJson = JSON.parse(txt);
          if (errorJson.message) errorMessage = errorJson.message;
        } catch (e) {}
        throw new Error(errorMessage);
      }

      console.log("Device removed successfully");

      // Update mock data
      const userRooms = mockDataRef.current[email] || [];
      mockDataRef.current[email] = userRooms.map((r) => {
        if (String(r.id) === String(roomId)) {
          return {
            ...r,
            devices: (r.devices || []).filter((d) => !d.id.startsWith(deviceId + "_")),
            deviceList: (r.deviceList || []).filter((id) => id !== deviceId),
          };
        }
        return r;
      });
    } catch (e) {
      console.error("API Error", e);
      throw e;
    } finally {
      setLoading(false);
    }
  };

  const adminUpdateRoomName = async (
    email: string,
    roomId: string,
    newName: string,
  ) => {
    setLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const res = await fetch(`${CONFIG.API_URL}/api/updateroomname`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({
          emailId: email,
          roomId: roomId,
          newRoomName: newName,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const txt = await res.text();
        let errorMessage = `Failed to update room name: ${res.status}`;
        try {
          const errorJson = JSON.parse(txt);
          if (errorJson.message) errorMessage = errorJson.message;
        } catch (e) {}
        throw new Error(errorMessage);
      }

      // Update mock data
      const userRooms = mockDataRef.current[email] || [];
      mockDataRef.current[email] = userRooms.map((r) =>
        String(r.id) === String(roomId) ? { ...r, name: newName, icon: getIconForRoomName(newName) } : r,
      );
    } catch (e) {
      console.error("API Error", e);
      throw e;
    } finally {
      setLoading(false);
    }
  };

  const adminResetPassword = async (email: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${CONFIG.API_URL}/api/resetpassword`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({ emailId: email }),
      });

      if (!res.ok) {
        const txt = await res.text();
        let errorMessage = `Failed to reset password: ${res.status}`;
        try {
          const errorJson = JSON.parse(txt);
          if (errorJson.message) errorMessage = errorJson.message;
        } catch (e) {}
        throw new Error(errorMessage);
      }

      toast.success("Password reset successfully");
    } catch (err: any) {
      console.error("Reset password error", err);
      toast.error(err.message || "Failed to reset password");
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Admin: show or hide one port in the user's app (port_Show_N)
  const adminSetPortVisibility = async (controllerId: string, portNumber: number, show: boolean) => {
    const res = await fetch(`${CONFIG.API_URL}/api/portvisibility`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": CONFIG.BACKEND_API_KEY,
      },
      body: JSON.stringify({ deviceId: controllerId, portNumber, show }),
    });
    if (!res.ok) {
      const errorJson = await res.json().catch(() => ({}));
      throw new Error(errorJson.error || errorJson.message || `Failed to update port: ${res.status}`);
    }
  };

  // Activate / deactivate a user (inactive users cannot log in)
  const adminSetUserStatus = async (email: string, status: "ACTIVE" | "INACTIVE") => {
    try {
      const res = await fetch(`${CONFIG.API_URL}/api/updateuserstatus`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify({ emailId: email, status }),
      });

      if (!res.ok) {
        const errorJson = await res.json().catch(() => ({}));
        throw new Error(errorJson.message || `Failed to update status: ${res.status}`);
      }

      toast.success(status === "ACTIVE" ? "User is active again" : "User is now inactive");
    } catch (err: any) {
      console.error("Update user status error", err);
      toast.error(err.message || "Failed to update user status");
      throw err;
    }
  };

    const postAdminDelete = async (endpoint: string, body: Record<string, string>, fallbackMsg: string) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    try {
      const res = await fetch(`${CONFIG.API_URL}/api/${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const txt = await res.text();
        let errorMessage = `${fallbackMsg}: ${res.status}`;
        try {
          const errorJson = JSON.parse(txt);
          if (errorJson.message) errorMessage = errorJson.message;
        } catch (e) {}
        throw new Error(errorMessage);
      }
    } catch (e) {
      console.error("API Error", e);
      throw e;
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const deleteAdminUser = async (email: string) => {
    await postAdminDelete("deleteuser", { emailId: email }, "Failed to delete user");
    // Clear any locally cached data for that user
    delete mockDataRef.current[email];
    localStorage.removeItem(`domus_cached_rooms_${email}`);
    localStorage.removeItem(`domus_cached_username_${email}`);
    toast.success("User deleted successfully");
  };

  const deleteAdminDevice = async (deviceId: string) => {
    await postAdminDelete("deletesystemdevice", { deviceId }, "Failed to delete device");
    toast.success("Device deleted successfully");
  };

  const getAdminStats = async (): Promise<AdminStats> => {
    const stats: AdminStats = {
      totalUsers: 0,
      activeUsers: 0,
      inactiveUsers: 0,
      totalDevices: 0,
    };

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);

      const response = await fetch(`${CONFIG.API_URL}/api/dashboard`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        // Map response to stats object if keys match directly
        if (data) {
          stats.totalUsers = data.totalUsers || 0;
          stats.activeUsers = data.activeUsers || 0;
          stats.inactiveUsers = data.inactiveUsers || 0;
          stats.totalDevices = data.totalDevices || 0;
        }
      }
    } catch (e) {
      console.error("Failed to fetch admin stats", e);
    }

    return stats;
  };

  const getAdminList = async (type: string): Promise<any[]> => {
    // Handle Device List
    if (type === "total_devices") {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);

        const response = await fetch(`${CONFIG.API_URL}/api/getalldevices`, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": CONFIG.BACKEND_API_KEY,
          },
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (response.ok) {
          const data = await response.json();
          const devices = data.devices || [];

          return devices.map((d: any) => {
            const assignedStatus = d.device_assigned_status;
            const isActive = assignedStatus === true || String(assignedStatus).toLowerCase() === "active";
            
            const devStatus = d.device_status || d.device_Status || "offline";
            const isOnline = String(devStatus).toLowerCase() === "online";

            return {
              id: d.id,
              col1: d.id,
              col3: d.device_assigned_at ? new Date(d.device_assigned_at).toLocaleDateString() : "-",
              status: isActive ? "Active" : "Inactive",
              deviceStatus: isOnline ? "Online" : "Offline",
            };
          });
        }
      } catch (e) {
        console.error("Failed to fetch devices", e);
      }
      return [];
    }

    // Handle User Lists via API
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(`${CONFIG.API_URL}/api/getallusers`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": CONFIG.BACKEND_API_KEY,
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        const users = data.users || [];

        let filtered = users;
        if (type === "active_users")
          filtered = users.filter((u: any) => u.status === "ACTIVE");
        if (type === "inactive_users")
          filtered = users.filter((u: any) => u.status !== "ACTIVE");

        return filtered.map((u: any) => ({
          id: u.id || u.emailId,
          email: u.emailId,
          col1: u.firstName || "-",
          col2: u.lastName || "-",
          col3: u.device_assigned_at ? new Date(u.device_assigned_at).toLocaleDateString() : "-",
          status: u.status,
        }));
      }
    } catch (error) {
      console.error("Error fetching users:", error);
    }
    return [];
  };

  useEffect(() => {
    if (!state.isLoggedIn) return;

    const q = query(collection(db, "scheduledPortChanges"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        snapshot.docChanges().forEach(async (change) => {
          if (change.type === "added" || change.type === "modified") {
            const data = change.doc.data();
            const portNumber = parseInt(data.Port_Number, 10);
            const fullDeviceId = `${data.deviceID}_${portNumber}`;

            if (data.active === true) {
              const timeVal = data.fromDate && data.onTime ? `${data.fromDate} ${data.onTime}` : "";
              updateDevice(fullDeviceId, {
                timer: {
                  type: "on",
                  time: timeVal,
                  active: true,
                  onTime: data.onTime || "",
                  offTime: data.offTime || "",
                  fromDate: data.fromDate || "",
                  endDate: data.endDate || "",
                  repeatWeekly: data.repeatWeekly !== undefined ? data.repeatWeekly : false,
                  repeatOn: data.repeatOn || [],
                }
              });
            } else {
              // If the timer is inactive, clear it locally
              updateDevice(fullDeviceId, { timer: undefined });

              const fetchUpdatedDevice = async () => {
                try {
                  const detailsRes = await fetch(`${CONFIG.API_URL}/api/getDeviceDetails`, {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                      "x-api-key": CONFIG.BACKEND_API_KEY,
                    },
                    body: JSON.stringify({ deviceList: [data.deviceID] }),
                  });

                  if (detailsRes.ok) {
                    const detailsJson = await detailsRes.json();
                    if (detailsJson.data && Array.isArray(detailsJson.data.devices)) {
                      const details = detailsJson.data.devices[0];
                      if (details) {
                        const statusKey = `Port_Status_${portNumber}`;
                        const statusVal = details[statusKey];
                        let isOn =
                          statusVal === "1" ||
                          statusVal === 1 ||
                          String(statusVal).toLowerCase() === "on";

                        const trans = transitioningDevicesRef.current[fullDeviceId];
                        const isTransitioning = trans && (Date.now() - trans.timestamp < 6000);
                        if (isTransitioning) {
                          isOn = trans.targetOn;
                        }

                        updateDevice(fullDeviceId, { isOn, isTransitioning: isTransitioning || undefined });
                      }
                    }
                  }
                } catch (err) {
                  console.error("Failed to fetch device details on schedule change", err);
                }
              };

              // Fetch immediately
              fetchUpdatedDevice();
              // Fetch again after 2 seconds to allow hardware sync
              setTimeout(fetchUpdatedDevice, 2000);
              // Fetch again after 5 seconds as a fallback
              setTimeout(fetchUpdatedDevice, 5000);
            }
          } else if (change.type === "removed") {
             const data = change.doc.data();
             const portNumber = parseInt(data.Port_Number, 10);
             const fullDeviceId = `${data.deviceID}_${portNumber}`;
             updateDevice(fullDeviceId, { timer: undefined });
          }
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "scheduledPortChanges");
      }
    );

    return () => unsubscribe();
  }, [state.isLoggedIn]);

  useEffect(() => {
    if (!state.isLoggedIn) return;

    const q = query(collection(db, "deviceData"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === "added" || change.type === "modified") {
            const docId = change.doc.id;
            const docData = change.doc.data();

            setState(prev => {
              let hasChanged = false;
              const newRooms = prev.rooms.map(room => {
                let roomChanged = false;
                const newDevices = room.devices.map(device => {
                  if (device.id.startsWith(docId + "_")) {
                    const portIndex = device.id.split("_")[1];
                    const data = docData.values || docData;
                    const statusKey = `Port_Status_${portIndex}`;
                    const labelKey = `label_Name_${portIndex}`;

                    const statusVal = data[statusKey];
                    if (statusVal !== undefined || data[labelKey] !== undefined || docData.device_status !== undefined || docData.device_Status !== undefined) {
                      const trans = transitioningDevicesRef.current[device.id];
                      const belongsToTransition = !!(trans && (Date.now() - trans.timestamp < 6000));
                      const deviceTransitioning = !!device.isTransitioning;
                      const newIsOn = belongsToTransition ? trans.targetOn : (statusVal === "1" || statusVal === 1 || statusVal === true || String(statusVal).toLowerCase() === "on");
                      const newName = data[labelKey] || device.name;
                      
                      let newType = device.type;
                      if (data[labelKey]) {
                        newType = getDeviceTypeFromName(newName);
                      }

                      const devStatus = docData.device_status || docData.device_Status || device.deviceStatus || "offline";
                      const newVisible = data[`port_Show_${portIndex}`] !== false;

                      if (
                        device.isOn !== newIsOn || 
                        device.name !== newName || 
                        device.type !== newType || 
                        deviceTransitioning !== belongsToTransition ||
                        device.deviceStatus !== devStatus ||
                        device.visible !== newVisible
                      ) {
                        roomChanged = true;
                        return { 
                          ...device, 
                          isOn: newIsOn, 
                          name: newName, 
                          type: newType, 
                          isTransitioning: belongsToTransition || undefined,
                          deviceStatus: devStatus,
                          visible: newVisible,
                        };
                      }
                    }
                  }
                  return device;
                });

                if (roomChanged) {
                  hasChanged = true;
                  return { ...room, devices: newDevices };
                }
                return room;
              });

              if (!hasChanged) return prev;
              return { ...prev, rooms: newRooms };
            });
          }
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, "deviceData");
      }
    );

    return () => unsubscribe();
  }, [state.isLoggedIn]);

  return (
    <HomeContext.Provider
      value={{
        state,
        loading,
        isRestoring,
        login,
        changeInitialPassword,
        logout,
        toggleDevice,
        updateDevice,
        setTimer,
        deleteTimer,
        toggleRoomPower,
        setDevicesPower,
        updateProfile,
        updateRoomName,
        adminCreateUser,
        adminCreateRoom,
        adminDeleteRoom,
        adminAddDevice,
        adminRemoveDevice,
        adminUpdateRoomName,
        adminResetPassword,
        adminSetUserStatus,
        adminSetPortVisibility,
        getAdminStats,
        getAdminList,
        deleteAdminUser,
        deleteAdminDevice,
        fetchUserRooms: fetchRoomsForUser,
      }}
    >
      {children}
    </HomeContext.Provider>
  );
};

// Rooms as the user should see them: ports hidden by the admin (port_Show_N = false) removed
export const visibleRooms = (rooms: Room[]): Room[] =>
  rooms.map((r) => ({ ...r, devices: (r.devices || []).filter((d) => d.visible !== false) }));

export const useHome = () => {
  const context = useContext(HomeContext);
  if (!context) throw new Error("useHome must be used within a HomeProvider");
  return context;
};
