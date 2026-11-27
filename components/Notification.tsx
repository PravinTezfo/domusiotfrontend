import React, { useState } from 'react';

export interface NotificationState {
  show: boolean;
  message: string;
  type: 'success' | 'error';
}

export const useNotification = () => {
  const [notification, setNotification] = useState<NotificationState>({
    show: false,
    message: '',
    type: 'success',
  });

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ show: true, message, type });
    setTimeout(() => {
      setNotification((prev) => ({ ...prev, show: false }));
    }, 3000);
  };

  return { notification, showNotification };
};

export const NotificationPopup: React.FC<{ notification: NotificationState }> = ({ notification }) => {
  if (!notification.show) return null;

  return (
    <div className="fixed top-6 left-1/2 transform -translate-x-1/2 z-[100] w-full max-w-xs px-4">
      <div className={`p-4 rounded-2xl shadow-2xl border flex items-center gap-3 animate-in fade-in slide-in-from-top-4 duration-300 ${
        notification.type === 'success' 
          ? 'bg-slate-800 border-green-500/50 text-green-400' 
          : 'bg-slate-800 border-red-500/50 text-red-400'
      }`}>
        <div className={`p-2 rounded-full ${notification.type === 'success' ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
          {notification.type === 'success' ? (
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          )}
        </div>
        <p className="font-bold text-sm">{notification.message}</p>
      </div>
    </div>
  );
};
