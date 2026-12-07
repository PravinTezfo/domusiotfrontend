import { useCallback } from "react";
import { apiFetch } from "./api";
import { HomeShared } from "./types";

// Current user's profile + room name
export function useProfile({ state, setState, setLoading }: HomeShared) {
  const updateProfile = useCallback(
    async (firstName: string, lastName: string) => {
      setLoading(true);
      try {
        const res = await apiFetch("updateaccount", {
          method: "PUT",
          body: JSON.stringify({ emailId: state.email, firstName, lastName }),
          timeoutMs: 30000,
        });
        if (!res.ok) throw new Error("API Error");
        const fullName = `${firstName} ${lastName}`.trim();
        setState((prev) => ({ ...prev, userName: fullName }));
      } catch (err) {
        console.error("Update profile error", err);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [state.email, setState, setLoading],
  );

  const updateRoomName = useCallback(
    async (roomId: string, newName: string) => {
      setState((prev) => ({
        ...prev,
        rooms: prev.rooms.map((room) => (room.id === roomId ? { ...room, name: newName } : room)),
      }));
      try {
        await apiFetch("updateroomname", {
          method: "PUT",
          body: JSON.stringify({ emailId: state.email, roomId, newRoomName: newName }),
        });
      } catch (e) {
        console.error("API Error", e);
      }
    },
    [state.email, setState],
  );

  return { updateProfile, updateRoomName };
}
