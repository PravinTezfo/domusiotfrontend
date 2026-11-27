
import React, { useState } from 'react';
import { useHome } from '../../context/HomeContext';
import { Header } from '../../components/Layout';
import { useNotification, NotificationPopup } from '../../components/Notification';

export const SettingsScreen: React.FC = () => {
  const { state, logout, updateProfile, changeInitialPassword, loading } = useHome();
  const [view, setView] = useState<'main' | 'editProfile' | 'changePassword' | 'contactUs'>('main');

  // Change Password State
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confPass, setConfPass] = useState('');

  // Password Visibility State
  const [showCurrPass, setShowCurrPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfPass, setShowConfPass] = useState(false);

  // Notification State
  const { notification, showNotification } = useNotification();

  const handleUpdateProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const firstName = formData.get('firstName') as string;
    const lastName = formData.get('lastName') as string;
    
    try {
        await updateProfile(firstName, lastName);
        showNotification("Profile updated successfully");
        setTimeout(() => setView('main'), 1000);
    } catch (error) {
        showNotification("Failed to update profile", 'error');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass !== confPass) {
        showNotification("New passwords do not match", 'error');
        return;
    }
    if (newPass.length < 6) {
        showNotification("Password must be at least 6 characters", 'error');
        return;
    }

    try {
        await changeInitialPassword(state.email, currPass, newPass);
        showNotification("Password updated successfully");
        setCurrPass('');
        setNewPass('');
        setConfPass('');
        setTimeout(() => setView('main'), 1000);
    } catch (error) {
        showNotification("Failed to update password", 'error');
    }
  };

  const EyeIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
  );

  const EyeOffIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>
  );

  if (view === 'editProfile') {
    const nameParts = state.userName ? state.userName.split(' ') : [];
    const defaultFirstName = nameParts[0] || '';
    const defaultLastName = nameParts.slice(1).join(' ') || '';

    return (
      <>
        <Header title="Edit Profile" onBack={() => setView('main')} userName={state.userName} />
        <div className="flex-1 overflow-y-auto p-6">
          <form onSubmit={handleUpdateProfile} className="space-y-6">
            <div className="flex gap-4">
                <div className="flex-1">
                   <label className="block text-xs font-bold text-slate-400 uppercase mb-2">First Name</label>
                   <input name="firstName" defaultValue={defaultFirstName} type="text" className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 text-white focus:ring-2 focus:ring-indigo-500 outline-none" required />
                </div>
                <div className="flex-1">
                   <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Last Name</label>
                   <input name="lastName" defaultValue={defaultLastName} type="text" className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 text-white focus:ring-2 focus:ring-indigo-500 outline-none" />
                </div>
            </div>
            <div>
               <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Email Address</label>
               <input 
                 name="email" 
                 defaultValue={state.email} 
                 type="email" 
                 className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 text-slate-400 focus:ring-2 focus:ring-indigo-500 outline-none cursor-not-allowed" 
                 disabled 
                 title="Email cannot be changed"
               />
               <p className="text-[10px] text-slate-500 mt-1">To change your email address, please contact support.</p>
            </div>
            <button 
                type="submit" 
                disabled={loading}
                className="w-full bg-indigo-500 hover:bg-indigo-600 text-white font-bold p-4 rounded-2xl shadow-lg shadow-indigo-500/20 disabled:opacity-50"
            >
                {loading ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </div>
      </>
    );
  }

  if (view === 'changePassword') {
     return (
      <>
        <Header title="Change Password" onBack={() => setView('main')} userName={state.userName} />
        <div className="flex-1 overflow-y-auto p-6">
          <form onSubmit={handleChangePassword} className="space-y-6">
            <div>
               <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Current Password</label>
               <div className="relative">
                 <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-500"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                 </div>
                 <input 
                    type={showCurrPass ? "text" : "password"} 
                    value={currPass}
                    onChange={e => setCurrPass(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 pl-12 pr-12 text-white focus:ring-2 focus:ring-indigo-500 outline-none" 
                    required
                 />
                 <button
                    type="button"
                    onClick={() => setShowCurrPass(!showCurrPass)}
                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-500 hover:text-white transition-colors"
                  >
                    {showCurrPass ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
               </div>
            </div>
            <div>
               <label className="block text-xs font-bold text-slate-400 uppercase mb-2">New Password</label>
               <div className="relative">
                 <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-500"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                 </div>
                 <input 
                    type={showNewPass ? "text" : "password"} 
                    value={newPass}
                    onChange={e => setNewPass(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 pl-12 pr-12 text-white focus:ring-2 focus:ring-indigo-500 outline-none" 
                    required
                 />
                 <button
                    type="button"
                    onClick={() => setShowNewPass(!showNewPass)}
                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-500 hover:text-white transition-colors"
                  >
                    {showNewPass ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
               </div>
            </div>
            <div>
               <label className="block text-xs font-bold text-slate-400 uppercase mb-2">Confirm Password</label>
               <div className="relative">
                 <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-500"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                 </div>
                 <input 
                    type={showConfPass ? "text" : "password"} 
                    value={confPass}
                    onChange={e => setConfPass(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-2xl p-4 pl-12 pr-12 text-white focus:ring-2 focus:ring-indigo-500 outline-none" 
                    required
                 />
                 <button
                    type="button"
                    onClick={() => setShowConfPass(!showConfPass)}
                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-500 hover:text-white transition-colors"
                  >
                    {showConfPass ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
               </div>
            </div>
            <button 
                type="submit" 
                disabled={loading}
                className="w-full bg-indigo-500 hover:bg-indigo-600 text-white font-bold p-4 rounded-2xl shadow-lg shadow-indigo-500/20 disabled:opacity-50"
            >
                {loading ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      </>
    );
  }

  if (view === 'contactUs') {
     return (
      <>
        <Header title="Contact Us" onBack={() => setView('main')} userName={state.userName} />
        <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center text-center justify-center space-y-6">
           <div className="w-20 h-20 bg-indigo-500/10 rounded-full flex items-center justify-center text-indigo-400 mb-4">
               <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
           </div>
           <h2 className="text-xl font-bold">We're here to help</h2>
           <p className="text-slate-400">Have questions or need assistance with your Domus smart home setup?</p>
           
           <div className="w-full space-y-4 pt-4">
               <div className="bg-slate-800 p-4 rounded-2xl border border-slate-700 flex items-center gap-4 text-left">
                   <div className="p-3 bg-slate-700 rounded-xl"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg></div>
                   <div>
                       <div className="text-xs text-slate-400 font-bold uppercase">Email Us</div>
                       <div className="text-indigo-400">support@domusiot.com</div>
                   </div>
               </div>
               <div className="bg-slate-800 p-4 rounded-2xl border border-slate-700 flex items-center gap-4 text-left">
                   <div className="p-3 bg-slate-700 rounded-xl"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg></div>
                   <div>
                       <div className="text-xs text-slate-400 font-bold uppercase">Call Us</div>
                       <div className="text-indigo-400">+91 9876543210</div>
                   </div>
               </div>
           </div>
        </div>
      </>
    );
  }

  // Main Settings View
  return (
    <>
      <Header title="Profile" subtitle="Manage your account" userName={state.userName} />
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* User Card */}
        <div className="bg-slate-800 p-6 rounded-3xl border border-slate-700 flex flex-col items-center text-center relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-24 bg-gradient-to-b from-indigo-500/20 to-transparent pointer-events-none" />
          <div className="w-24 h-24 bg-indigo-500 rounded-full flex items-center justify-center text-3xl font-bold text-white mb-4 shadow-lg shadow-indigo-500/30 ring-4 ring-indigo-500/20 z-10">
            {state.userName ? state.userName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'JD'}
          </div>
          <h2 className="text-xl font-bold text-white relative z-10">{state.userName}</h2>
          <p className="text-slate-400 text-sm relative z-10">{state.email}</p>
        </div>

        {/* Menu List */}
        <div className="space-y-3">
             <button onClick={() => setView('editProfile')} className="w-full bg-slate-800 p-4 rounded-2xl border border-slate-700 flex items-center justify-between group hover:bg-slate-750 transition-colors">
                <div className="flex items-center gap-4">
                    <div className="p-2 bg-slate-700 rounded-lg text-indigo-400 group-hover:text-white transition-colors">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                    </div>
                    <span className="font-semibold text-slate-200">Edit Profile</span>
                </div>
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-500"><path d="m9 18 6-6-6-6"/></svg>
             </button>

             <button onClick={() => setView('changePassword')} className="w-full bg-slate-800 p-4 rounded-2xl border border-slate-700 flex items-center justify-between group hover:bg-slate-750 transition-colors">
                <div className="flex items-center gap-4">
                    <div className="p-2 bg-slate-700 rounded-lg text-indigo-400 group-hover:text-white transition-colors">
                       <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    </div>
                    <span className="font-semibold text-slate-200">Change Password</span>
                </div>
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-500"><path d="m9 18 6-6-6-6"/></svg>
             </button>

             <button onClick={() => setView('contactUs')} className="w-full bg-slate-800 p-4 rounded-2xl border border-slate-700 flex items-center justify-between group hover:bg-slate-750 transition-colors">
                <div className="flex items-center gap-4">
                    <div className="p-2 bg-slate-700 rounded-lg text-indigo-400 group-hover:text-white transition-colors">
                       <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                    </div>
                    <span className="font-semibold text-slate-200">Contact Us</span>
                </div>
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-500"><path d="m9 18 6-6-6-6"/></svg>
             </button>
        </div>

        {/* Logout */}
        <button 
          onClick={logout}
          className="w-full bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/20 font-bold py-4 rounded-2xl transition flex items-center justify-center gap-2 mt-auto"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>
          Sign Out
        </button>
      </div>
      {/* Notification Popup */}
      <NotificationPopup notification={notification} />
    </>
  );
};
