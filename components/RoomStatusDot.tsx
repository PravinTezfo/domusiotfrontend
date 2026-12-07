import { Room } from "../types";
import { isRoomOnline, useHome } from "../context/HomeContext";

export default function RoomStatusDot({ room }: { room: Room }) {
  const { isOnline } = useHome();
  const online = isRoomOnline(room, isOnline);
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <span className={`h-2.5 w-2.5 rounded-full ${online ? "bg-green-500" : "bg-red-500"}`} aria-hidden />
      <span className={online ? "text-green-600" : "text-red-600"}>{online ? "Online" : "Offline"}</span>
    </span>
  );
}
