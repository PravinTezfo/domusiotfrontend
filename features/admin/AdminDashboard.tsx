
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useHome } from '../../context/HomeContext';
import { Header } from '../../components/Layout';

export const AdminDashboard: React.FC = () => {
  const { state, getAdminStats } = useHome();
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    totalUsers: 0,
    activeUsers: 0,
    inactiveUsers: 0,
    totalDevices: 0
  });
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadStats = async () => {
    try {
      const res = await getAdminStats();
      setStats(res);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  const handleRefresh = () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    loadStats();
  };

  useEffect(() => {
    loadStats();
  }, []);

  return (
    <>
      <Header 
        title="Admin Dashboard" 
        subtitle="System Overview" 
        userName={state.userName} 
        onRefresh={handleRefresh}
      />
      
      <main 
        className="flex-1 overflow-y-auto p-6 space-y-6 relative"
      >
        {isRefreshing && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 bg-indigo-500 text-white px-4 py-1 rounded-full text-xs font-bold animate-bounce shadow-lg">
            Refreshing...
          </div>
        )}
        {loading ? (
          <div className="flex justify-center p-8">
            <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4">
                <button 
                    onClick={() => navigate('/admin/list/total_users')}
                    className="bg-slate-800 p-4 rounded-2xl border border-slate-700 text-left hover:bg-slate-750 transition-colors active:scale-95 duration-200"
                >
                    <div className="text-slate-400 text-xs font-bold uppercase mb-1">Total Users</div>
                    <div className="text-2xl font-bold text-white">{stats.totalUsers}</div>
                </button>
                <button 
                    onClick={() => navigate('/admin/list/total_devices')}
                    className="bg-slate-800 p-4 rounded-2xl border border-slate-700 text-left hover:bg-slate-750 transition-colors active:scale-95 duration-200"
                >
                    <div className="text-slate-400 text-xs font-bold uppercase mb-1">Number of Devices</div>
                    <div className="text-2xl font-bold text-indigo-400">{stats.totalDevices}</div>
                </button>
                <button 
                    onClick={() => navigate('/admin/list/active_users')}
                    className="bg-slate-800 p-4 rounded-2xl border border-slate-700 text-left hover:bg-slate-750 transition-colors active:scale-95 duration-200"
                >
                    <div className="text-slate-400 text-xs font-bold uppercase mb-1">Active Users</div>
                    <div className="text-2xl font-bold text-green-400">{stats.activeUsers}</div>
                </button>
                <button 
                    onClick={() => navigate('/admin/list/inactive_users')}
                    className="bg-slate-800 p-4 rounded-2xl border border-slate-700 text-left hover:bg-slate-750 transition-colors active:scale-95 duration-200"
                >
                    <div className="text-slate-400 text-xs font-bold uppercase mb-1">Inactive Users</div>
                    <div className="text-2xl font-bold text-slate-500">{stats.inactiveUsers}</div>
                </button>
            </div>

            <button 
                onClick={() => navigate('/admin/create-user')}
                className="w-full bg-indigo-500 hover:bg-indigo-600 text-white font-bold p-5 rounded-2xl shadow-lg shadow-indigo-500/30 flex items-center justify-center gap-3"
            >
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" x2="20" y1="8" y2="14"/><line x1="23" x2="17" y1="11" y2="11"/></svg>
                Onboard New User
            </button>
          </>
        )}
      </main>
    </>
  );
};
