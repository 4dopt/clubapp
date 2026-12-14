import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { isPasswordRecoveryPending } from './supabase';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { SplashScreen } from './components/SplashScreen';

import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { GolfJourney } from './pages/GolfJourney';
import { Rewards } from './pages/Rewards';
import { Booking } from './pages/Booking';
import { BookingDrivingRange } from './pages/BookingDrivingRange';
import { BookingNineHoles } from './pages/BookingNineHoles';
import { BookingPuttCrazy } from './pages/BookingPuttCrazy';
import { BookingDarts } from './pages/BookingDarts';
import { BookingEvents } from './pages/BookingEvents';
import { Profile } from './pages/Profile';
import { HelpSupport } from './pages/HelpSupport';
import { MembershipUpgrade } from './pages/MembershipUpgrade';

import { AdminDashboard } from './pages/AdminDashboard';
import { AdminAnalytics } from './pages/AdminAnalytics';
import { AdminScan } from './pages/AdminScan';
import { AdminMembers } from './pages/AdminMembers';
import { AdminRewards } from './pages/AdminRewards';
import { AdminBookings } from './pages/AdminBookings';

import { InstallPwaPrompt } from './components/InstallPwaPrompt';

function ProtectedRoute({ children, roleRequired }: { children: React.ReactNode; roleRequired?: 'admin' | 'member' }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div
        style={{
          padding: '64px 20px',
          textAlign: 'center',
          color: 'var(--slate-grey)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '60vh',
          gap: '10px',
          fontSize: '0.88rem',
          fontWeight: 600,
        }}
      >
        Loading PlayGolf...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (roleRequired === 'admin' && user.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

function AppRoutes() {
  const { user } = useAuth();
  const location = useLocation();
  const [splashFinished, setSplashFinished] = useState(false);
  const [recoveryTick, setRecoveryTick] = useState(0);

  React.useEffect(() => {
    const onRecovery = () => setRecoveryTick((t) => t + 1);
    window.addEventListener('playgolf-password-recovery', onRecovery);
    return () => window.removeEventListener('playgolf-password-recovery', onRecovery);
  }, []);

  void recoveryTick;
  const recoveryActive = isPasswordRecoveryPending();

  const isOnAdminRoute = user?.role === 'admin' && location.pathname.startsWith('/admin');

  React.useEffect(() => {
    if (isOnAdminRoute) {
      document.body.classList.add('admin-body');
    } else {
      document.body.classList.remove('admin-body');
    }
    return () => {
      document.body.classList.remove('admin-body');
    };
  }, [isOnAdminRoute]);

  const viewportClasses = [
    'app-viewport',
    user ? 'has-bottom-nav' : '',
    isOnAdminRoute ? 'is-admin' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={viewportClasses}>
      {!splashFinished && <SplashScreen onFinish={() => setSplashFinished(true)} />}

      <Header />

      {recoveryActive && location.pathname !== '/login' ? (
        <Navigate to="/login?mode=recovery" replace />
      ) : null}

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', width: '100%' }}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<Navigate to="/login?mode=recovery" replace />} />

          {/* Member Protected Routes */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/journey"
            element={
              <ProtectedRoute>
                <GolfJourney />
              </ProtectedRoute>
            }
          />
          <Route
            path="/rewards"
            element={
              <ProtectedRoute>
                <Rewards />
              </ProtectedRoute>
            }
          />
          <Route
            path="/booking"
            element={
              <ProtectedRoute>
                <Booking />
              </ProtectedRoute>
            }
          />
          <Route
            path="/booking/driving-range"
            element={
              <ProtectedRoute>
                <BookingDrivingRange />
              </ProtectedRoute>
            }
          />
          <Route
            path="/booking/nine-holes"
            element={
              <ProtectedRoute>
                <BookingNineHoles />
              </ProtectedRoute>
            }
          />
          <Route
            path="/booking/putt-crazy"
            element={
              <ProtectedRoute>
                <BookingPuttCrazy />
              </ProtectedRoute>
            }
          />
          <Route
            path="/booking/darts-interactive"
            element={
              <ProtectedRoute>
                <BookingDarts />
              </ProtectedRoute>
            }
          />
          <Route
            path="/booking/events"
            element={
              <ProtectedRoute>
                <BookingEvents />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile/upgrade"
            element={
              <ProtectedRoute>
                <MembershipUpgrade />
              </ProtectedRoute>
            }
          />
          <Route
            path="/support"
            element={
              <ProtectedRoute>
                <HelpSupport />
              </ProtectedRoute>
            }
          />
          <Route path="/help" element={<Navigate to="/support" replace />} />
          <Route path="/history" element={<Navigate to="/profile" replace />} />

          {/* Admin Protected Routes */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute roleRequired="admin">
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/scan"
            element={
              <ProtectedRoute roleRequired="admin">
                <AdminScan />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/members"
            element={
              <ProtectedRoute roleRequired="admin">
                <AdminMembers />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/rewards"
            element={
              <ProtectedRoute roleRequired="admin">
                <AdminRewards />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/bookings"
            element={
              <ProtectedRoute roleRequired="admin">
                <AdminBookings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/analytics"
            element={
              <ProtectedRoute roleRequired="admin">
                <AdminAnalytics />
              </ProtectedRoute>
            }
          />

          {/* Fallback route */}
          <Route
            path="*"
            element={<Navigate to={user ? (user.role === 'admin' ? '/admin' : '/dashboard') : '/login'} replace />}
          />
        </Routes>
      </main>

      <InstallPwaPrompt />
      <BottomNav />
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
