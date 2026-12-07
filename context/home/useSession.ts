import { MutableRefObject, useCallback, useEffect } from "react";
import toast from "react-hot-toast";
import { Room } from "../../types";
import { apiFetch, throwApiError } from "./api";
import { HomeShared } from "./types";

interface SessionDeps {
  fetchRoomsForUser: (email: string, disableLoader?: boolean) => Promise<Room[]>;
  lastRoomsFetchOkRef: MutableRefObject<boolean>;
}

// Login, logout, password change and session restore
export function useSession(
  { state, setState, setLoading, setIsRestoring }: HomeShared,
  { fetchRoomsForUser, lastRoomsFetchOkRef }: SessionDeps,
) {
  const initializeUserSession = useCallback(
    async (email: string, role: "user" | "admin" = "user") => {
      let displayName = email.split("@")[0];
      displayName = displayName.charAt(0).toUpperCase() + displayName.slice(1);

      // Cached name + rooms give an instant start
      const cachedName = localStorage.getItem(`domus_cached_username_${email}`);
      const cachedRoomsRaw = localStorage.getItem(`domus_cached_rooms_${email}`);

      let hasLoadedFromCache = false;
      let initialRooms: Room[] = [];
      let initialName = displayName;
      if (cachedName && cachedName.trim() !== "") initialName = cachedName;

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

      if (hasLoadedFromCache) {
        setState((prev) => ({
          ...prev,
          userName: initialName,
          email,
          isLoggedIn: true,
          role,
          rooms: initialRooms,
        }));
        setIsRestoring(false);
      }

      // Account details and rooms sync in parallel
      let freshDisplayName = initialName;
      let freshRooms: Room[] = [];
      let accountDisabled = false;
      let roomsFetchOk = false;

      const tasks: Promise<void>[] = [
        (async () => {
          try {
            const accRes = await apiFetch(`getaccount?emailId=${encodeURIComponent(email)}`, {
              method: "GET",
              timeoutMs: 15000,
            });
            if (accRes.ok) {
              const accData = await accRes.json();
              if (accData.data) {
                // An admin may have deactivated this account since the last login
                if (accData.data.status && accData.data.status !== "ACTIVE") accountDisabled = true;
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
        })(),
      ];

      if (role === "user") {
        tasks.push(
          (async () => {
            freshRooms = await fetchRoomsForUser(email, true);
            roomsFetchOk = lastRoomsFetchOkRef.current;
          })(),
        );
      }

      await Promise.all(tasks);

      if (accountDisabled) {
        localStorage.removeItem("domus_user_email");
        localStorage.removeItem("domus_user_role");
        localStorage.removeItem(`domus_cached_rooms_${email}`);
        localStorage.removeItem(`domus_cached_username_${email}`);
        setState({ rooms: [], userName: "", email: "", isLoggedIn: false, role: "user" });
        toast.error("This account is inactive. Contact your administrator.");
        return;
      }

      // If the server answered, its list wins (even when empty); otherwise keep cached rooms
      if (role === "user" && !roomsFetchOk) {
        toast.error("Couldn't load your rooms. Check your connection and tap refresh.", {
          id: "rooms-load",
        });
      }

      setState((prev) => {
        const nameChanged = prev.userName !== freshDisplayName;
        const roomsChanged =
          role === "user" && roomsFetchOk
            ? JSON.stringify(prev.rooms) !== JSON.stringify(freshRooms)
            : false;
        const loginOrRoleChanged = !prev.isLoggedIn || prev.role !== role || prev.email !== email;
        if (!nameChanged && !roomsChanged && !loginOrRoleChanged) return prev;

        return {
          ...prev,
          userName: freshDisplayName,
          email,
          isLoggedIn: true,
          role,
          rooms: role === "user" ? (roomsFetchOk ? freshRooms : prev.rooms) : [],
        };
      });
    },
    [fetchRoomsForUser, lastRoomsFetchOkRef, setState, setIsRestoring],
  );

  // Restore the previous session on app start
  useEffect(() => {
    (async () => {
      try {
        const storedEmail = localStorage.getItem("domus_user_email");
        const storedRole = localStorage.getItem("domus_user_role") as "user" | "admin" | null;
        if (storedEmail) await initializeUserSession(storedEmail, storedRole || "user");
      } catch (err) {
        console.error("Session restoration failed:", err);
      } finally {
        setIsRestoring(false);
      }
    })();
  }, [initializeUserSession, setIsRestoring]);

  const login = async (
    email: string,
    password: string,
  ): Promise<{ forcePasswordChange: boolean; role: string }> => {
    setLoading(true);
    try {
      const res = await apiFetch("login", {
        method: "POST",
        body: JSON.stringify({ emailId: email, password }),
        timeoutMs: 30000,
      });
      if (!res.ok) await throwApiError(res, "Authentication failed");

      const { data } = await res.json();
      const role = data.role && data.role.toLowerCase() === "admin" ? "admin" : "user";

      if (data && data.forcePasswordChange) return { forcePasswordChange: true, role };

      await initializeUserSession(email, role);
      localStorage.setItem("domus_user_email", email);
      localStorage.setItem("domus_user_role", role);
      return { forcePasswordChange: false, role };
    } catch (err) {
      console.error("Login process error:", err);
      const message =
        err instanceof Error ? (err.name === "AbortError" ? "Request timed out." : err.message) : "Network error";
      console.error(`Login failed: ${message}`);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const changeInitialPassword = async (email: string, oldPass: string, newPass: string) => {
    setLoading(true);
    try {
      const res = await apiFetch("changepassword", {
        method: "POST",
        body: JSON.stringify({ emailId: email, oldPassword: oldPass, newPassword: newPass }),
        timeoutMs: 30000,
      });
      if (!res.ok) throw new Error("Failed to update password");

      // Re-login to set session; role doesn't change on password change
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
    setState({ rooms: [], userName: "", email: "", isLoggedIn: false, role: "user" });
  };

  return { login, changeInitialPassword, logout };
}
