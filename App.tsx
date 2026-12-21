
import React, { PropsWithChildren } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { MobileContainer } from './components/Layout';
import { BottomNav } from './components/BottomNav';
import { HomeProvider, useHome } from './context/HomeContext';
import { LoginScreen } from './features/auth/LoginScreen';
import { HomeScreen } from './features/dashboard/HomeScreen';
import { RoomDetailScreen } from './features/room/RoomDetailScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { EnergyScreen } from './features/energy/EnergyScreen';
import { PortWattageScreen } from './features/energy/PortWattageScreen';
import { AdminDashboard } from './features/admin/AdminDashboard';
import { AdminUserSetup } from './features/admin/AdminUserSetup';
import { AdminRoomDetail } from './features/admin/AdminRoomDetail';
import { AdminListPage } from './features/admin/AdminListPage';

import { ErrorBoundary } from './components/ErrorBoundary';
import { Toaster } from 'react-hot-toast';
import { VoiceAssistant } from './features/voice/VoiceAssistant';
import { NoInternetScreen } from './components/NoInternetScreen';

const ua = navigator.userAgent;
const isChrome = /Chrome\//.test(ua) && !/Firefox|Edg|OPR/.test(ua);
const mem = (navigator as any).deviceMemory;
if (
  localStorage.getItem('lite') === '1' ||
  (isChrome && ((mem && mem <= 2) || navigator.hardwareConcurrency <= 4))
) {
  document.documentElement.classList.add('lite');
}

const PublicRoute = ({ children }: PropsWithChildren) => {
  const { state } = useHome();
  if (state.isLoggedIn) {
      return <Navigate to={state.role === 'admin' ? '/admin' : '/'} replace />;
  }
  return <>{children}</>;
};

const ProtectedRoute = ({ children, requireAdmin }: PropsWithChildren<{ requireAdmin?: boolean }>) => {
  const { state, isRestoring } = useHome();
  
  if (isRestoring) {
    return (
        <MobileContainer>
            <div className="flex flex-1 flex-col items-center justify-center min-h-screen bg-slate-900">
                <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
            </div>
        </MobileContainer>
    );
  }

  if (!state.isLoggedIn) {
    return <Navigate to="/login" replace />;
  }

  if (requireAdmin && state.role !== 'admin') {
      return <Navigate to="/" replace />;
  }

  // Redirect admin users to admin dashboard if they try to access user routes
  if (!requireAdmin && state.role === 'admin') {
      return <Navigate to="/admin" replace />;
  }

  return <>{children}</>;
};

const MainLayout = ({ children }: PropsWithChildren) => (
  <>
    {children}
    <BottomNav />
  </>
);

const AdminLayout = ({ children }: PropsWithChildren) => (
  <>
    {children}
    <BottomNav />
  </>
);

const MainApp: React.FC = () => {
  return (
    <HashRouter>
      <Routes>
        <Route path="/login" element={
          <PublicRoute>
            <MobileContainer>
              <LoginScreen />
            </MobileContainer>
          </PublicRoute>
        } />
        
        {/* Admin Routes */}
        <Route path="/admin/*" element={
            <ProtectedRoute requireAdmin>
                <MobileContainer>
                    <Routes>
                        <Route path="/" element={<AdminLayout><AdminDashboard /></AdminLayout>} />
                        <Route path="/settings" element={<AdminLayout><SettingsScreen /></AdminLayout>} />
                        <Route path="/list/:type" element={<AdminLayout><AdminListPage /></AdminLayout>} />
                        <Route path="/create-user" element={<AdminUserSetup />} />
                        <Route path="/user/:email" element={<AdminUserSetup />} />
                        <Route path="/user/:email/room/:roomId" element={<AdminRoomDetail />} />
                    </Routes>
                </MobileContainer>
            </ProtectedRoute>
        } />

        {/* User Routes */}
        <Route path="/*" element={
          <ProtectedRoute>
            <MobileContainer>
              <Routes>
                <Route path="/" element={<MainLayout><HomeScreen /></MainLayout>} />
                <Route path="/settings" element={<MainLayout><SettingsScreen /></MainLayout>} />
                <Route path="/room/:roomId" element={<RoomDetailScreen />} />
                <Route path="/energy" element={<MainLayout><EnergyScreen /></MainLayout>} />
                <Route path="/energy/watts" element={<PortWattageScreen />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              <VoiceAssistant />
            </MobileContainer>
          </ProtectedRoute>
        } />
      </Routes>
    </HashRouter>
  );
};

const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <HomeProvider>
        <MainApp />
        <NoInternetScreen />
        <Toaster position="top-center" />
      </HomeProvider>
    </ErrorBoundary>
  );
};

export default App;
