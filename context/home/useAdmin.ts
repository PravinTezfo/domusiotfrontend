import toast from "react-hot-toast";
import { Device, PortKind, Room } from "../../types";
import { apiFetch, throwApiError } from "./api";
import { getDeviceStatus, getDeviceTypeFromName, getIconForRoomName, getPortKind, getPortType, isOnValue } from "./helpers";
import { AdminStats, HomeShared } from "./types";

// One row of the admin "Total Devices" table, from a deviceData document (REST or Firestore)
export function toAdminDeviceRow(d: any) {
  const assigned = d.device_assigned_status;
  const isActive = assigned === true || String(assigned).toLowerCase() === "active";
  const isOnline = String(getDeviceStatus(d)).toLowerCase() === "online";
  return {
    id: d.id,
    col1: d.id,
    col3: d.device_assigned_at ? new Date(d.device_assigned_at).toLocaleDateString() : "-",
    status: isActive ? "Active" : "Inactive",
    deviceStatus: isOnline ? "Online" : "Offline",
  };
}

// Admin-only operations (users, rooms, devices)
export function useAdmin({ setLoading, mockDataRef }: HomeShared) {
  // loading flag + logging + rethrow around an admin call
  const withLoading = async <T,>(fn: () => Promise<T>): Promise<T> => {
    setLoading(true);
    try {
      return await fn();
    } catch (e) {
      console.error("API Error", e);
      throw e;
    } finally {
      setLoading(false);
    }
  };

  const adminCreateUser = (email: string) =>
    withLoading(async () => {
      const res = await apiFetch("createUser", {
        method: "POST",
        body: JSON.stringify({ emailId: email }),
        timeoutMs: 30000,
      });
      if (!res.ok) await throwApiError(res, "Failed to create user");
      console.log("User created:", await res.json());
      if (!mockDataRef.current[email]) mockDataRef.current[email] = [];
    });

  const adminCreateRoom = (email: string, roomName: string) =>
    withLoading(async () => {
      const res = await apiFetch("createroom", {
        method: "POST",
        body: JSON.stringify({ emailId: email, roomName }),
        timeoutMs: 30000,
      });
      if (!res.ok) await throwApiError(res, "Failed to create room");

      const data = await res.json();
      console.log("Room created:", data);
      const newRoomId = data.newRoom?.roomId || `room_${Date.now()}`;
      const newRoomName = data.newRoom?.roomName || roomName;

      const userRooms = mockDataRef.current[email] || [];
      if (!userRooms.some((r) => String(r.id) === String(newRoomId))) {
        const newRoom: Room = {
          id: newRoomId,
          name: newRoomName,
          icon: getIconForRoomName(newRoomName),
          devices: [],
          deviceList: [],
        };
        mockDataRef.current[email] = [...userRooms, newRoom];
      }
    });

  const adminDeleteRoom = (email: string, roomId: string) =>
    withLoading(async () => {
      const res = await apiFetch("deleteroom", {
        method: "POST",
        body: JSON.stringify({ emailId: email, roomId }),
        timeoutMs: 30000,
      });
      if (!res.ok) await throwApiError(res, "Failed to delete room");
      console.log("Room deleted successfully");
      const userRooms = mockDataRef.current[email] || [];
      mockDataRef.current[email] = userRooms.filter((r) => String(r.id) !== String(roomId));
    });

  const adminAddDevice = (email: string, roomId: string, deviceId: string) =>
    withLoading(async () => {
      const res = await apiFetch("adddevicetouser", {
        method: "POST",
        body: JSON.stringify({ emailId: email, roomId, deviceId }),
        timeoutMs: 30000,
      });
      if (!res.ok) await throwApiError(res, "Failed to add device");
      console.log("Device added:", await res.json());

      // Read the new controller's ports
      const newDevices: Device[] = [];
      try {
        const detailsRes = await apiFetch("getDeviceDetails", {
          method: "POST",
          body: JSON.stringify({ deviceList: [deviceId] }),
          timeoutMs: 30000,
        });
        if (detailsRes.ok) {
          const json = await detailsRes.json();
          const details = Array.isArray(json.data?.devices) ? json.data.devices[0] : undefined;
          if (details) {
            for (let i = 0; i < 6; i++) {
              if (details[`label_Name_${i}`] === undefined) continue;
              const name = details[`label_Name_${i}`] || `Device ${i + 1}`;
              newDevices.push({
                id: `${deviceId}_${i}`,
                name,
                type: getPortType(name, getPortKind(details, i)),
                isOn: isOnValue(details[`Port_Status_${i}`]),
                deviceStatus: getDeviceStatus(details),
                visible: details[`port_Show_${i}`] !== false,
                kind: getPortKind(details, i),
              });
            }
          }
        }
      } catch (detailsErr) {
        console.error("Failed to fetch new device details:", detailsErr);
      }

      if (newDevices.length === 0) {
        newDevices.push({
          id: deviceId,
          name: `Device ${deviceId.slice(-4)}`,
          type: getDeviceTypeFromName(""),
          isOn: false,
        });
      }

      const userRooms = mockDataRef.current[email] || [];
      mockDataRef.current[email] = userRooms.map((r) =>
        r.id === roomId
          ? { ...r, devices: [...r.devices, ...newDevices], deviceList: [...(r.deviceList || []), deviceId] }
          : r,
      );
    });

  const adminRemoveDevice = (email: string, roomId: string, deviceId: string) =>
    withLoading(async () => {
      const res = await apiFetch("deletedevice", {
        method: "PUT",
        body: JSON.stringify({ emailID: email, deviceID: deviceId, roomID: roomId }),
        timeoutMs: 30000,
      });
      if (!res.ok) await throwApiError(res, "Failed to remove device");
      console.log("Device removed successfully");

      const userRooms = mockDataRef.current[email] || [];
      mockDataRef.current[email] = userRooms.map((r) =>
        String(r.id) === String(roomId)
          ? {
              ...r,
              devices: (r.devices || []).filter((d) => !d.id.startsWith(deviceId + "_")),
              deviceList: (r.deviceList || []).filter((id) => id !== deviceId),
            }
          : r,
      );
    });

  const adminUpdateRoomName = (email: string, roomId: string, newName: string) =>
    withLoading(async () => {
      const res = await apiFetch("updateroomname", {
        method: "PUT",
        body: JSON.stringify({ emailId: email, roomId, newRoomName: newName }),
        timeoutMs: 30000,
      });
      if (!res.ok) await throwApiError(res, "Failed to update room name");

      const userRooms = mockDataRef.current[email] || [];
      mockDataRef.current[email] = userRooms.map((r) =>
        String(r.id) === String(roomId) ? { ...r, name: newName, icon: getIconForRoomName(newName) } : r,
      );
    });

  const adminResetPassword = async (email: string) => {
    setLoading(true);
    try {
      const res = await apiFetch("resetpassword", {
        method: "POST",
        body: JSON.stringify({ emailId: email }),
      });
      if (!res.ok) await throwApiError(res, "Failed to reset password");
      toast.success("Password reset successfully");
    } catch (err: any) {
      console.error("Reset password error", err);
      toast.error(err.message || "Failed to reset password");
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Show or hide one port in the user's app (port_Show_N)
  const adminSetPortVisibility = async (controllerId: string, portNumber: number, show: boolean) => {
    const res = await apiFetch("portvisibility", {
      method: "PUT",
      body: JSON.stringify({ deviceId: controllerId, portNumber, show }),
    });
    if (!res.ok) {
      const errorJson = await res.json().catch(() => ({}));
      throw new Error(errorJson.error || errorJson.message || `Failed to update port: ${res.status}`);
    }
  };

  // Admin-only: mark a port as geyser / water pump (null = normal port)
  const adminSetPortKind = async (controllerId: string, portNumber: number, kind: PortKind | null) => {
    const res = await apiFetch("portkind", {
      method: "PUT",
      body: JSON.stringify({ deviceId: controllerId, portNumber, kind }),
    });
    if (!res.ok) {
      const errorJson = await res.json().catch(() => ({}));
      throw new Error(errorJson.error || errorJson.message || `Failed to update port: ${res.status}`);
    }
  };

  // Activate / deactivate a user (inactive users cannot log in)
  const adminSetUserStatus = async (email: string, status: "ACTIVE" | "INACTIVE") => {
    try {
      const res = await apiFetch("updateuserstatus", {
        method: "PUT",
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

  const postAdminDelete = async (endpoint: string, body: Record<string, string>, fallback: string) => {
    try {
      const res = await apiFetch(endpoint, { method: "POST", body: JSON.stringify(body), timeoutMs: 30000 });
      if (!res.ok) await throwApiError(res, fallback);
    } catch (e) {
      console.error("API Error", e);
      throw e;
    }
  };

  const deleteAdminUser = async (email: string) => {
    await postAdminDelete("deleteuser", { emailId: email }, "Failed to delete user");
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
    const stats: AdminStats = { totalUsers: 0, activeUsers: 0, inactiveUsers: 0, totalDevices: 0 };
    try {
      const res = await apiFetch("dashboard", { method: "GET", timeoutMs: 30000 });
      if (res.ok) {
        const data = await res.json();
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
    if (type === "total_devices") {
      try {
        const res = await apiFetch("getalldevices", { method: "GET", timeoutMs: 30000 });
        if (res.ok) {
          const data = await res.json();
          return (data.devices || []).map(toAdminDeviceRow);
        }
      } catch (e) {
        console.error("Failed to fetch devices", e);
      }
      return [];
    }

    try {
      const res = await apiFetch("getallusers", { method: "GET", timeoutMs: 5000 });
      if (res.ok) {
        const data = await res.json();
        const users = data.users || [];
        let filtered = users;
        if (type === "active_users") filtered = users.filter((u: any) => u.status === "ACTIVE");
        if (type === "inactive_users") filtered = users.filter((u: any) => u.status !== "ACTIVE");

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

  return {
    adminCreateUser,
    adminCreateRoom,
    adminDeleteRoom,
    adminAddDevice,
    adminRemoveDevice,
    adminUpdateRoomName,
    adminResetPassword,
    adminSetUserStatus,
    adminSetPortVisibility,
    adminSetPortKind,
    getAdminStats,
    getAdminList,
    deleteAdminUser,
    deleteAdminDevice,
  };
}
