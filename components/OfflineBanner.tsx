import { useHome } from "../context/HomeContext";

export default function OfflineBanner() {
  const { isOnline } = useHome();
  if (isOnline) return null;
  return (
    <div role="alert" className="bg-red-600 text-white text-sm text-center py-2 px-4">
      No internet connection. Device status and controls are unavailable.
    </div>
  );
}
