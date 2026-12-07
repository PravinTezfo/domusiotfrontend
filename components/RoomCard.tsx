import { Room } from "../types";
import { isRoomOnline, useHome } from "../context/HomeContext";

interface RoomCardProps {
  room: Room; // pass the entry from state.rooms (not visibleRooms) so hidden ports still count for online status
  onClick?: () => void;
}

// Room tile for the Home page: icon + online/offline dot, name, "N Devices • M On"
export default function RoomCard({ room, onClick }: RoomCardProps) {
  const { isOnline } = useHome();
  const online = isRoomOnline(room, isOnline);

  const shown = room.devices.filter((d) => d.visible !== false);
  const onCount = shown.filter((d) => d.isOn).length;

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full text-left rounded-2xl border border-slate-700/60 bg-slate-800/50 p-4 active:scale-[0.98] transition-transform"
    >
      <div className="flex items-start justify-between">
        <span className="text-3xl leading-none">{room.icon}</span>
        <span
          className="inline-flex items-center gap-1.5 text-[11px] font-medium"
          title={online ? "Online" : "Offline"}
        >
          <span
            className={`h-2.5 w-2.5 rounded-full ${online ? "bg-green-500" : "bg-red-500"}`}
            aria-hidden
          />
          <span className={online ? "text-green-400" : "text-red-400"}>
            {online ? "Online" : "Offline"}
          </span>
        </span>
      </div>

      <div className="mt-4 text-base font-semibold text-white">{room.name}</div>
      <div className="mt-1 text-xs text-slate-400">
        {shown.length} Devices • {onCount} On
      </div>
    </button>
  );
}
