
import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useHome } from '../context/HomeContext';

export const BottomNav: React.FC = () => {
  const location = useLocation();
  const { state } = useHome();
  const isAdmin = state.role === 'admin';
  
  const homePath = isAdmin ? '/admin' : '/';
  const settingsPath = isAdmin ? '/admin/settings' : '/settings';

  const activeTab = location.pathname.includes('settings') ? 'settings' : location.pathname.startsWith('/energy') ? 'energy' : 'home';

  return (
    <nav className="p-4 bg-slate-900 border-t border-slate-800 safe-area-bottom z-50">
      <div className="flex justify-around items-center">
        <Link 
          to={homePath}
          className={`p-2 flex flex-col items-center gap-1 transition-colors ${activeTab === 'home' ? 'text-indigo-400' : 'text-slate-500 hover:text-slate-300'}`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          <span className="text-[10px] font-bold uppercase tracking-tighter">Home</span>
        </Link>
        {!isAdmin && (
          <Link
            to="/energy"
            className={`p-2 flex flex-col items-center gap-1 transition-colors ${activeTab === 'energy' ? 'text-indigo-400' : 'text-slate-500 hover:text-slate-300'}`}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>
            <span className="text-[10px] font-bold uppercase tracking-tighter">Energy</span>
          </Link>
        )}
        <Link 
          to={settingsPath}
          className={`p-2 flex flex-col items-center gap-1 transition-colors ${activeTab === 'settings' ? 'text-indigo-400' : 'text-slate-500 hover:text-slate-300'}`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          <span className="text-[10px] font-bold uppercase tracking-tighter">Profile</span>
        </Link>
      </div>
    </nav>
  );
};
