import React, { Suspense, lazy, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { isPasswordRecoveryPending } from './supabase';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { SplashScreen } from './components/SplashScreen';
import { InstallPwaPrompt } from './components/InstallPwaPrompt';

import { Login } from './pages/Login';

// Code-split member, legal & admin routes so initial mobile load stays fast and light
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Offers = lazy(() => import('./pages/Offers').then((m) => ({ default: m.Offers })));
const Rewards = lazy(() => import('./pages/Rewards').then((m) => ({ default: m.Rewards })));
const Booking = lazy(() => import('./pages/Booking').then((m) => ({ default: m.Booking })));
const BookingDrivingRange = lazy(() =>
  import('./pages/BookingDrivingRange').then((m) => ({ default: m.BookingDrivingRange }))
);
const BookingNineHoles = lazy(() =>
  import('./pages/BookingNineHoles').then((m) => ({ default: m.BookingNineHoles }))
);
const BookingPuttCrazy = lazy(() =>
  import('./pages/BookingPuttCrazy').then((m) => ({ default: m.BookingPuttCrazy }))
);
const BookingDarts = lazy(() => import('./pages/BookingDarts').then((m) => ({ default: m.BookingDarts })));
const BookingEvents = lazy(() => import('./pages/BookingEvents').then((m) => ({ default: m.BookingEvents })));
const Profile = lazy(() => import('./pages/Profile').then((m) => ({ default: m.Profile })));
const HelpSupport = lazy(() => import('./pages/HelpSupport').then((m) => ({ default: m.HelpSupport })));
const MembershipUpgrade = lazy(() =>
  import('./pages/MembershipUpgrade').then((m) => ({ default: m.MembershipUpgrade }))
);
const PrivacyPolicy = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.PrivacyPolicy })));
const TermsOfService = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.TermsOfService })));

const AdminDashboard = lazy(() =>
  import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const AdminAnalytics = lazy(() =>
  import('./pages/AdminAnalytics').then((m) => ({ default: m.AdminAnalytics }))
);
const AdminScan = lazy(() => import('./pages/AdminScan').then((m) => ({ default: m.AdminScan })));
const AdminMembers = lazy(() => import('./pages/AdminMembers').then((m) => ({ default: m.AdminMembers })));
const AdminRewards = lazy(() => import('./pages/AdminRewards').then((m) => ({ default: m.AdminRewards })));
const AdminBookings = lazy(() => import('./pages/AdminBookings').then((m) => ({ default: m.AdminBookings })));
const AdminVisits = lazy(() => import('./pages/AdminVisits').then((m) => ({ default: m.AdminVisits })));
const AdminDriverHires = lazy(() =>
  import('./pages/AdminDriverHires').then((m) => ({ default: m.AdminDriverHires }))
);

function PageLoader() {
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
        minHeight: '50vh',
        gap: '10px',
        fontSize: '0.88rem',
        fontWeight: 600,
      }}
    >
      Loading PlayGolf...
    </div>
  );
}

function ProtectedRoute({ children, roleRequired }: { children: React.ReactNode; roleRequired?: 'admin' | 'member' }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <PageLoader />;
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
  const isPublicLegalRoute = location.pathname === '/privacy' || location.pathname === '/terms';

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

      {recoveryActive && location.pathname !== '/login' && !isPublicLegalRoute ? (
        <Navigate to="/login?mode=recovery" replace />
      ) : null}

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', width: '100%' }}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/reset-password" element={<Navigate to="/login?mode=recovery" replace />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsOfService />} />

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
              path="/offers"
              element={
                <ProtectedRoute>
                  <Offers />
                </ProtectedRoute>
              }
            />
            <Route path="/journey" element={<Navigate to="/offers" replace />} />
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
              path="/admin/visits"
              element={
                <ProtectedRoute roleRequired="admin">
                  <AdminVisits />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/driver-hires"
              element={
                <ProtectedRoute roleRequired="admin">
                  <AdminDriverHires />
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
        </Suspense>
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
