import { Room } from "../types";
import { isRoomOnline, useHome } from "../context/HomeContext";

interface RoomStatusDotProps {
  room: Room; // pass the unfiltered room from state.rooms so hidden ports still count
  showLabel?: boolean;
}

// Green = every controller in the room is online, red = offline (or no internet)
export default function RoomStatusDot({ room, showLabel = false }: RoomStatusDotProps) {
  const { isOnline } = useHome();
  const online = isRoomOnline(room, isOnline);
  const label = online ? "Online" : "Offline";

  return (
    <span className="inline-flex items-center gap-1.5 text-xs" title={label} role="img" aria-label={label}>
      <span
        className={`w-3 h-3 rounded-full ${
          online
            ? "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.8)]"
            : "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]"
        }`}
      />
      {showLabel && <span className={online ? "text-green-400" : "text-red-400"}>{label}</span>}
    </span>
  );
}
