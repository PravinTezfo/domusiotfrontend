import React, { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useHome } from "../../context/HomeContext";
import { Header } from "../../components/Layout";
import { Room } from "../../types";
import { useNotification, NotificationPopup } from "../../components/Notification";

export const AdminUserSetup: React.FC = () => {
  const { email: paramEmail } = useParams<{ email: string }>();
  const navigate = useNavigate();
  const {
    adminCreateUser,
    adminCreateRoom,
    adminDeleteRoom,
    fetchUserRooms,
    loading,
    state,
  } = useHome();

  // If paramEmail exists, we are in setup mode. If not, we are in create mode.
  const isCreateMode = !paramEmail;

  const [emailInput, setEmailInput] = useState("");
  const [userRooms, setUserRooms] = useState<Room[]>([]);
  // true until the first room list for this user has arrived
  const [roomsLoading, setRoomsLoading] = useState(!isCreateMode);

  // Room Creation State
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");

  // Delete Confirmation State
  const [deleteConfirmation, setDeleteConfirmation] = useState<{
    isOpen: boolean;
    roomId: string | null;
  }>({
    isOpen: false,
    roomId: null,
  });

  // Notification State
  const { notification, showNotification } = useNotification();

  // Initial load of rooms if we are managing an existing user
  useEffect(() => {
    if (!paramEmail) return;
    let cancelled = false; // ignore a late response after switching user
    setRoomsLoading(true);
    setUserRooms([]);
    fetchUserRooms(paramEmail, true)
      .then((rooms) => { if (!cancelled) setUserRooms(rooms); })
      .catch(() => { if (!cancelled) showNotification("Failed to load rooms", 'error'); })
      .finally(() => { if (!cancelled) setRoomsLoading(false); });
    return () => { cancelled = true; };
  }, [paramEmail]);

  const loadRooms = async (email: string) => {
    const rooms = await fetchUserRooms(email);
    setUserRooms(rooms);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminCreateUser(emailInput);
      // Redirect to the setup page for this user
      navigate(`/admin/user/${encodeURIComponent(emailInput)}`);
    } catch (err: any) {
      showNotification(err.message || "Failed to create user", 'error');
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paramEmail) return;
    try {
      await adminCreateRoom(paramEmail, newRoomName);
      setShowAddRoom(false);
      setNewRoomName("");
      // Reload rooms
      await loadRooms(paramEmail);
      showNotification("Room added successfully");
    } catch (e) {
      showNotification("Failed to add room", 'error');
    }
  };

  const handleDeleteClick = (roomId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteConfirmation({ isOpen: true, roomId });
  };

  const confirmDelete = async () => {
    if (!paramEmail || !deleteConfirmation.roomId) return;

    try {
      await adminDeleteRoom(paramEmail, deleteConfirmation.roomId);
      // Update local state directly to avoid stale data from immediate refetch
      setUserRooms((prev) =>
        prev.filter((r) => String(r.id) !== String(deleteConfirmation.roomId)),
      );
      setDeleteConfirmation({ isOpen: false, roomId: null });
      showNotification("Room deleted successfully");
    } catch (e) {
      showNotification("Failed to delete room", 'error');
    }
  };

  const cancelDelete = () => {
    setDeleteConfirmation({ isOpen: false, roomId: null });
  };

  if (isCreateMode) {
    return (
      <>
        <Header
          title="New User"
          onBack={() => navigate("/admin")}
          userName={state.userName}
        />
        <div className="p-6 flex-1 flex flex-col overflow-y-auto">
          <form onSubmit={handleCreateUser} className="space-y-4">
            <div>
              <label className="text-slate-400 text-xs font-bold uppercase mb-2 block">
                User Email
              </label>
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                placeholder="user@example.com"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-indigo-500 hover:bg-indigo-600 text-white font-bold p-4 rounded-2xl shadow-lg shadow-indigo-500/30 disabled:opacity-50"
            >
              {loading ? "Creating..." : "Create User"}
            </button>
          </form>
        </div>
      </>
    );
  }

  // Setup View (Add Rooms)
  return (
    <>
      <Header
        title="User Setup"
        subtitle={paramEmail}
        onBack={() => navigate("/admin")}
        userName={state.userName}
      />

      <main className="flex-1 overflow-y-auto p-6 space-y-6">
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-bold">Rooms</h2>
          <button
            onClick={() => setShowAddRoom(true)}
            className="bg-slate-800 hover:bg-slate-700 border border-slate-700 text-indigo-400 px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="12" x2="12" y1="5" y2="19" />
              <line x1="5" x2="19" y1="12" y2="12" />
            </svg>
            Add Room
          </button>
        </div>

        {roomsLoading ? (
          <div className="grid grid-cols-2 gap-4" role="status" aria-live="polite">
            <span className="sr-only">Loading rooms…</span>
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                aria-hidden="true"
                className="p-5 rounded-3xl bg-slate-800 border border-slate-700 motion-safe:animate-pulse"
              >
                <div className="w-9 h-9 rounded-xl bg-slate-700 mb-3" />
                <div className="h-4 w-3/4 rounded bg-slate-700 mb-2" />
                <div className="h-3 w-1/2 rounded bg-slate-700/70" />
              </div>
            ))}
          </div>
        ) : userRooms.length === 0 ? (
          <div className="text-center p-8 bg-slate-800/50 rounded-3xl border border-dashed border-slate-700 text-slate-500">
            No rooms added yet.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            {userRooms.map((room) => (
              <div
                key={room.id}
                className="relative group"
              >
                <button
                  onClick={() =>
                    navigate(
                      `/admin/user/${encodeURIComponent(paramEmail!)}/room/${room.id}`,
                    )
                  }
                  className="w-full p-5 rounded-3xl text-left transition bg-slate-800 border border-slate-700 hover:border-indigo-500/50 hover:shadow-lg hover:shadow-indigo-500/10"
                >
                  <div className="text-3xl mb-3">{room.icon}</div>
                  <h3 className="font-bold text-slate-100 truncate">
                    {room.name}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {(room.devices || []).length} Devices
                  </p>
                </button>
                <button
                  onClick={(e) => handleDeleteClick(room.id, e)}
                  className="absolute top-2 right-2 p-2 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors shadow-lg shadow-red-500/20"
                  title="Delete Room"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 6h18" />
                    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        )}
      </main>

      {showAddRoom && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/60">
          <div className="bg-slate-800 p-6 rounded-3xl w-full max-w-xs border border-white/10 shadow-2xl">
            <h4 className="text-lg font-bold mb-4 text-white">Add New Room</h4>
            <form onSubmit={handleCreateRoom} className="space-y-4">
              <input
                type="text"
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder="Room Name (e.g. Living Room)"
                className="w-full bg-slate-700 border-none text-white p-3 rounded-xl focus:ring-2 focus:ring-indigo-500"
                autoFocus
                required
              />
              <div className="flex gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => setShowAddRoom(false)}
                  className="flex-1 py-3 text-slate-400 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-3 bg-indigo-500 rounded-xl text-white font-bold"
                >
                  {loading ? "Adding..." : "Add"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteConfirmation.isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/60">
          <div className="bg-slate-800 p-6 rounded-3xl w-full max-w-xs border border-white/10 shadow-2xl">
            <h4 className="text-lg font-bold mb-2 text-white">Delete Room?</h4>
            <p className="text-sm text-slate-400 mb-6">
              Are you sure you want to delete this room? This action cannot be
              undone.
            </p>
            <div className="flex gap-2">
              <button
                onClick={cancelDelete}
                className="flex-1 py-3 bg-slate-700 hover:bg-slate-600 rounded-xl text-white font-bold transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={loading}
                className="flex-1 py-3 bg-red-500 hover:bg-red-600 rounded-xl text-white font-bold transition-colors"
              >
                {loading ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notification Popup */}
      <NotificationPopup notification={notification} />
    </>
  );
};
