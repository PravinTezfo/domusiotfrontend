
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useHome } from '../../context/HomeContext';

export const LoginScreen: React.FC = () => {
  const { login, changeInitialPassword, loading } = useHome();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  
  // Password Visibility State
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Password Change State
  const [isChangePasswordMode, setIsChangePasswordMode] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  
  // PWA Install Prompt State
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showPwaModal, setShowPwaModal] = useState(false);
  const [isIos, setIsIos] = useState(false);

  // Detect iOS and listen to beforeinstallprompt
  React.useEffect(() => {
    const ua = window.navigator.userAgent.toLowerCase();
    const isIosDevice = /iphone|ipad|ipod/.test(ua);
    setIsIos(isIosDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  // Show the modal when isChangePasswordMode becomes true
  React.useEffect(() => {
    if (isChangePasswordMode) {
      const timer = setTimeout(() => {
        setShowPwaModal(true);
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [isChangePasswordMode]);

  const handleInstallApp = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      try {
        const choiceResult = await deferredPrompt.userChoice;
        if (choiceResult.outcome === 'accepted') {
          console.log('User accepted the install prompt');
        } else {
          console.log('User dismissed the install prompt');
        }
      } catch (err) {
        console.error('PWA install prompt error:', err);
      }
      setDeferredPrompt(null);
    }
    setShowPwaModal(false);
  };

  // Error State
  const [error, setError] = useState<string | null>(null);
  
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    
    if (isChangePasswordMode) {
        if (newPassword !== confirmPassword) {
            setError("New passwords do not match.");
            return;
        }
        if (newPassword.length < 6) {
            setError("Password must be at least 6 characters.");
            return;
        }

        try {
            await changeInitialPassword(email, password, newPassword);
            navigate('/');
        } catch (error: any) {
            setError(error.message || "Failed to change password");
        }
        return;
    }

    if (email && password) {
        try {
            const result = await login(email, password);
            // Route based on role
            if (result.forcePasswordChange) {
                setIsChangePasswordMode(true);
            } else if (result.role === 'admin') {
                navigate('/admin');
            } else {
                navigate('/');
            }
        } catch (error: any) {
            setError(error.message || "Login failed");
        }
    }
  };

  const EyeIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
  );

  const EyeOffIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>
  );

  return (
    <div className="flex-1 flex flex-col relative overflow-y-auto bg-slate-900">
      {/* Background Graphic */}
      <div className="absolute top-0 inset-x-0 h-96 bg-gradient-to-b from-indigo-900 via-slate-900 to-slate-900 pointer-events-none opacity-50" />
      
      <div className="relative z-10 flex-1 flex flex-col px-8 py-12">
        <div className="flex-1 flex flex-col justify-center items-center text-center">
            {/* Logo */}
            <div className="w-24 h-24 bg-gradient-to-br from-indigo-500 to-indigo-600 rounded-3xl flex items-center justify-center mb-6 shadow-2xl shadow-indigo-500/20 transform">
                <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
            </div>
            
            <h1 className="text-4xl font-bold mb-2 tracking-tight text-white">
                {isChangePasswordMode ? 'Set Password' : 'Domus'}
            </h1>
            <p className="text-slate-400 mb-12 text-lg">
                {isChangePasswordMode 
                    ? 'Secure your account' 
                    : 'Control your home effortlessly'
                }
            </p>
            
            <form onSubmit={handleSubmit} className="w-full space-y-4">
                {error && (
                    <div className="bg-red-500/10 border border-red-500/20 text-red-500 p-4 rounded-2xl text-sm mb-4">
                        {error}
                    </div>
                )}
                {!isChangePasswordMode ? (
                    <>
                        <div className="space-y-4">
                            <div className="relative group">
                                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none transition-colors group-focus-within:text-indigo-400 text-slate-500">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
                                </div>
                                <input 
                                    type="email" 
                                    placeholder="Email Address" 
                                    className="w-full bg-slate-800/80 border border-slate-700 text-white p-4 pl-12 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:outline-none transition placeholder:text-slate-500"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="relative group">
                                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none transition-colors group-focus-within:text-indigo-400 text-slate-500">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                                </div>
                                <input 
                                    type={showPassword ? "text" : "password"}
                                    placeholder="Password" 
                                    className="w-full bg-slate-800/80 border border-slate-700 text-white p-4 pl-12 pr-12 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:outline-none transition placeholder:text-slate-500"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-500 hover:text-white transition-colors"
                                >
                                    {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                                </button>
                            </div>
                        </div>
                    </>
                ) : (
                    <>
                        <div className="w-full bg-slate-800/50 border border-slate-700 text-indigo-300 p-4 rounded-2xl text-left text-sm flex items-center gap-3 mb-4">
                             <div className="p-1.5 bg-indigo-500/20 rounded-lg">
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                             </div>
                             <span className="font-medium truncate">{email}</span>
                        </div>
                        <div className="space-y-4">
                            <div className="relative group">
                                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none transition-colors group-focus-within:text-indigo-400 text-slate-500">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                                </div>
                                <input 
                                    type={showNewPassword ? "text" : "password"} 
                                    placeholder="New Password" 
                                    className="w-full bg-slate-800/80 border border-slate-700 text-white p-4 pl-12 pr-12 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    required
                                    autoFocus
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowNewPassword(!showNewPassword)}
                                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-500 hover:text-white transition-colors"
                                >
                                    {showNewPassword ? <EyeOffIcon /> : <EyeIcon />}
                                </button>
                            </div>
                            <div className="relative group">
                                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none transition-colors group-focus-within:text-indigo-400 text-slate-500">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                                </div>
                                <input 
                                    type={showConfirmPassword ? "text" : "password"}
                                    placeholder="Confirm Password" 
                                    className="w-full bg-slate-800/80 border border-slate-700 text-white p-4 pl-12 pr-12 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-500 hover:text-white transition-colors"
                                >
                                    {showConfirmPassword ? <EyeOffIcon /> : <EyeIcon />}
                                </button>
                            </div>
                        </div>
                    </>
                )}
                
                <button 
                  disabled={loading || (isChangePasswordMode && (!newPassword || !confirmPassword)) || (!isChangePasswordMode && (!email || !password))}
                  className="w-full bg-indigo-500 hover:bg-indigo-600 active:bg-indigo-700 text-white font-bold p-4 rounded-2xl transition shadow-lg shadow-indigo-500/30 disabled:opacity-50 disabled:cursor-not-allowed mt-6 transform active:scale-[0.98]"
                >
                  {loading 
                    ? <span className="flex items-center justify-center gap-2"><div className="w-4 h-4 border-2 border-white/50 border-t-white rounded-full animate-spin"/> Processing...</span>
                    : (isChangePasswordMode ? 'Update & Login' : 'Sign In')
                  }
                </button>
                
                {isChangePasswordMode && (
                     <button 
                        type="button"
                        onClick={() => {
                            setIsChangePasswordMode(false);
                            setPassword('');
                            setNewPassword('');
                            setConfirmPassword('');
                        }}
                        className="text-slate-500 text-sm hover:text-white transition-colors w-full py-2"
                     >
                        Cancel
                     </button>
                )}
            </form>
        </div>
      </div>

      {showPwaModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/75 animate-fade-in">
          <div className="bg-slate-900 border border-slate-700/60 text-white rounded-3xl w-full max-w-sm shadow-2xl p-6 flex flex-col gap-5 overflow-y-auto max-h-[90vh]">
            
            {/* Header / Logo */}
            <div className="flex flex-col items-center text-center gap-3">
              <div className="w-16 h-16 bg-gradient-to-br from-indigo-500 to-indigo-600 rounded-2xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
                <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
              </div>
              <h2 className="text-xl font-bold tracking-tight text-white mt-2">Install Domus App</h2>
              <p className="text-slate-400 text-center text-xs leading-relaxed">
                Add Domus Smart Home directly to your home screen for quick fullscreen control, instant launching, and a seamless native mobile design.
              </p>
            </div>

            {/* Feature Highlights */}
            <div className="bg-slate-800/50 border border-slate-700/40 rounded-2xl p-4 space-y-3">
              <div className="flex gap-3">
                <div className="p-1.5 bg-indigo-500/10 text-indigo-400 rounded-lg h-fit flex-shrink-0">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                </div>
                <div className="text-left">
                  <h4 className="text-xs font-bold text-slate-200">Instant Access</h4>
                  <p className="text-[11px] text-slate-400">Launch instantly from your home screen, skipping the browser URL bar.</p>
                </div>
              </div>

              <div className="flex gap-3">
                <div className="p-1.5 bg-indigo-500/10 text-indigo-400 rounded-lg h-fit flex-shrink-0">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4M4 20l5-5m11 1v4m0 0h-4m4 0l-5-5" /></svg>
                </div>
                <div className="text-left">
                  <h4 className="text-xs font-bold text-slate-200">Fullscreen Window</h4>
                  <p className="text-[11px] text-slate-400">No navigation tabs, giving full screen dedication to your controls.</p>
                </div>
              </div>
            </div>

            {/* Step-by-step guidance for non-native browsers or Safari */}
            {(!deferredPrompt || isIos) ? (
              <div className="bg-indigo-950/45 border border-indigo-500/20 text-indigo-200/90 rounded-2xl p-4 text-xs space-y-2 text-left">
                <div className="font-bold flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-indigo-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  How to Install:
                </div>
                {isIos ? (
                  <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300">
                    <li>Tap Safari's <span className="font-bold text-indigo-400">Share</span> button at bottom.</li>
                    <li>Scroll down and select <span className="font-bold text-indigo-400">Add to Home Screen</span>.</li>
                  </ol>
                ) : (
                  <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300">
                    <li>Click your browser’s <span className="font-bold text-indigo-400">Options / Menu</span> (three dots/lines icon).</li>
                    <li>Choose <span className="font-bold text-indigo-400">Install App</span> or <span className="font-bold text-indigo-400">Add to Home screen</span>.</li>
                  </ol>
                )}
              </div>
            ) : null}

            {/* Action Buttons */}
            <div className="flex flex-col gap-2 mt-1">
              {deferredPrompt && !isIos ? (
                <button
                  onClick={handleInstallApp}
                  className="w-full py-3 bg-indigo-500 hover:bg-indigo-600 active:scale-[0.98] rounded-xl text-white font-bold text-sm tracking-wide transition shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                  Install Now
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowPwaModal(false)}
                  className="w-full py-3 bg-indigo-500 hover:bg-indigo-600 active:scale-[0.98] rounded-xl text-white font-bold text-sm tracking-wide transition"
                >
                  Done, I understand
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowPwaModal(false)}
                className="w-full py-2.5 text-slate-400 hover:text-white font-medium text-xs tracking-wide transition-colors"
              >
                No thanks, maybe later
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};
