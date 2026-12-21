
import React, { PropsWithChildren } from 'react';
import { useNavigate } from 'react-router-dom';
import { useHome } from '../context/HomeContext';

export const MobileContainer: React.FC<PropsWithChildren> = ({ children }) => {
  return (
    <div className="h-[100dvh] w-full max-w-md mx-auto bg-slate-900 shadow-2xl relative overflow-hidden flex flex-col">
      {children}
    </div>
  );
};

export const Header: React.FC<{ title: string; subtitle?: string; onBack?: () => void; userName?: string; onEdit?: () => void; onRefresh?: () => void; actions?: React.ReactNode }> = ({ title, subtitle, onBack, userName, onEdit, onRefresh, actions }) => {
  const navigate = useNavigate();
  const { state } = useHome();
  const initials = userName
    ? userName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
    : 'JD';

  const handleProfileClick = () => {
    if (state.role === 'admin') {
      navigate('/admin/settings');
    } else {
      navigate('/settings');
    }
  };

  return (
    <header className="p-6 flex items-center justify-between z-10 shrink-0">
      <div className="flex-1 min-w-0">
        {onBack && (
          <button onClick={onBack} className="mb-2 p-2 -ml-2 hover:bg-white/10 rounded-full transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-chevron-left"><path d="m15 18-6-6 6-6"/></svg>
          </button>
        )}
        <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-white truncate">{title}</h1>
            {onEdit && (
                <button onClick={onEdit} className="p-1 text-slate-500 hover:text-white transition-colors">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
                </button>
            )}
        </div>
        {subtitle && <p className="text-slate-400 text-sm mt-1 truncate">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-3">
        {actions}
        {onRefresh && (
          <button 
            onClick={onRefresh}
            className="p-2 text-slate-400 hover:text-white hover:bg-white/10 rounded-full transition active:rotate-180 duration-500"
            title="Refresh"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M3 21v-5h5"/></svg>
          </button>
        )}
        <button 
          onClick={handleProfileClick}
          className="w-10 h-10 rounded-full bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center hover:bg-indigo-500/30 transition active:scale-90"
        >
          <span className="text-indigo-400 font-bold">{initials}</span>
        </button>
      </div>
    </header>
  );
};
