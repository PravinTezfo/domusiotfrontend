
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useHome, visibleRooms } from '../../context/HomeContext';
import { Header } from '../../components/Layout';
import RoomStatusDot from '../../components/RoomStatusDot';

export const HomeScreen: React.FC = () => {
  const { state, fetchUserRooms } = useHome();
  const navigate = useNavigate();
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  // only ports the admin lets this user see
  const rooms = React.useMemo(() => visibleRooms(state.rooms), [state.rooms]);

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await fetchUserRooms(state.email);
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <>
      <Header 
        title={`Hi, ${state.userName}`} 
        subtitle="Welcome back home" 
        userName={state.userName}
        onRefresh={handleRefresh}
      />
      
      <main 
        className="flex-1 overflow-y-auto p-6 space-y-8 relative"
      >
        {isRefreshing && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 bg-indigo-500 text-white px-4 py-1 rounded-full text-xs font-bold animate-bounce shadow-lg">
            Refreshing...
          </div>
        )}
        <div>
          <div className="flex justify-between items-center mb-4 px-2">
            <h2 className="text-lg font-bold">Your Rooms</h2>
          </div>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-4">
            {rooms.length === 0 ? (
              <div className="col-span-2 text-center p-12 bg-slate-800/30 rounded-3xl border border-dashed border-slate-700">
                <div className="text-4xl mb-4 opacity-20">🔌</div>
                <p className="text-slate-500 font-medium">No device found</p>
                <p className="text-xs text-slate-600 mt-2">Contact admin to link devices to your account</p>
              </div>
            ) : (
              rooms.map(room => {
                const activeCount = (room.devices || []).filter(d => d.isOn).length;
                return (
                  <button 
                    key={room.id}
                    onClick={() => navigate(`/room/${room.id}`)}
                    className={`p-5 rounded-3xl text-left transition group border ${activeCount > 0 ? 'bg-indigo-600/10 border-indigo-500/30' : 'bg-slate-800/50 border-slate-700/50'} hover:bg-slate-800`}
                  >
                    <div className="flex justify-between items-start mb-3">
                      <div className="text-3xl">{room.icon}</div>
                      {/* green = online, red = offline; uses the unfiltered room so hidden ports still count */}
                      <RoomStatusDot room={state.rooms.find(r => r.id === room.id) ?? room} />
                    </div>
                    <h3 className="font-bold text-slate-100 group-hover:text-indigo-400 transition-colors truncate">{room.name}</h3>
                    <p className="text-xs text-slate-400">{(room.devices || []).length} Devices • {activeCount} On</p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </main>
    </>
  );
};
