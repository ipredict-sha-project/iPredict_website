import { lazy, Suspense } from 'react'
import { BrowserRouter as Router, Routes, Route, useLocation, Navigate } from 'react-router-dom'
import PropTypes from 'prop-types'
import './App.css'

import { useAuth } from './context/AuthContext'
import { useSmartNotifications } from './hooks/useSmartNotifications'

const Dashboard = lazy(() => import('./Components/Dashboard/Dashboard'))
const Alerts = lazy(() => import('./Components/Alerts/Alerts'))
const Analytics = lazy(() => import('./Components/Analytics/Analytics'))
const Devices = lazy(() => import('./Components/Devices/Devices'))
const Forgetpass = lazy(() => import('./Components/Forgetpass/Forgetpass'))
const Reports = lazy(() => import('./Components/Reports/Reports'))
const Security = lazy(() => import('./Components/Security/Security'))
const Sensors = lazy(() => import('./Components/Sensors/Sensors'))
const Otp = lazy(() => import('./Components/Otp/Otp'))
const Settings = lazy(() => import('./Components/Settings/Settings'))
const Signin = lazy(() => import('./Components/Sign in/Signin'))
const CreateAdmin = lazy(() => import('./Components/CreateAdmin/CreateAdmin'))
const ResetPassword = lazy(() => import('./Components/ResetPassword/ResetPassword'))
const ForcePasswordReset = lazy(() => import('./Components/ForcePasswordReset/ForcePasswordReset'))
const Support = lazy(() => import('./Components/support/support'))
const UserSupport = lazy(() => import('./Components/UserSupport/UserSupport'))
const UserHome = lazy(() => import('./Components/UserHome/UserHome'))
const Users = lazy(() => import('./Components/Users/Users'))
const Profile = lazy(() => import('./Components/Profile/Profile'))
const Notifications = lazy(() => import('./Components/Notifications/Notifications'))
const Incidents = lazy(() => import('./Components/Incidents/Incidents'))
const Maintenance = lazy(() => import('./Components/Maintenance/Maintenance'))
const TopNavigationBar = lazy(() => import('./Common/TopNavigationBar'))
const Footer = lazy(() => import('./Common/Footer'))

const BYPASS_AUTH = import.meta.env.VITE_BYPASS_AUTH === 'true';
const BYPASS_AUTH_ENABLED = BYPASS_AUTH && !import.meta.env.PROD;
const USER_SUPPORT_ALLOWED_ROLES = import.meta.env.DEV
  ? ['User', 'Admin', 'Super Admin']
  : ['User'];
const USER_HOME_ALLOWED_ROLES = ['User', 'Admin', 'Super Admin'];
const ROLE_PERMISSION_FALLBACK = {
  'Super Admin': ['*'],
  Admin: ['users.manage', 'devices.manage', 'support.create'],
  User: ['support.create'],
};

const isForceResetRequired = (user) => Boolean(user?.passwordResetRequired || user?.forcePasswordReset);

const getDefaultAuthedRoute = (user) => {
  if (isForceResetRequired(user)) {
    return '/force-password-reset';
  }

  const role = user?.role;
  if (role === 'User') {
    return '/user-home';
  }

  return '/dashboard';
};

const getLoginRouteForPath = (pathname = '') => {
  return String(pathname || '').startsWith('/user-') ? '/user-login' : '/';
};

function RouteFallback() {
  return (
    <div className="w-full p-6 text-sm text-slate-500">
      Loading page...
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { currentUser, loading, otpVerified, otpSessionReady } = useAuth();
  const location = useLocation();

  if (BYPASS_AUTH_ENABLED) {
    return children;
  }

  if (loading) {
    return null;
  }

  if (!otpSessionReady) {
    return null;
  }

  if (!currentUser) {
    return <Navigate to={getLoginRouteForPath(location.pathname)} replace />;
  }

  if (!otpVerified) {
    return <Navigate to="/otp" replace />;
  }

  if (isForceResetRequired(currentUser) && location.pathname !== '/force-password-reset') {
    return <Navigate to="/force-password-reset" replace />;
  }

  return children;
}

ProtectedRoute.propTypes = {
  children: PropTypes.node.isRequired,
};

function PublicOnlyRoute({ children }) {
  const { currentUser, loading, otpVerified, otpSessionReady } = useAuth();

  if (BYPASS_AUTH_ENABLED) {
    return children;
  }

  if (loading) {
    return null;
  }

  if (currentUser && !otpSessionReady) {
    return null;
  }

  if (currentUser) {
    if (!otpVerified) {
      return <Navigate to="/otp" replace />;
    }

    return <Navigate to={getDefaultAuthedRoute(currentUser)} replace />;
  }

  return children;
}

PublicOnlyRoute.propTypes = {
  children: PropTypes.node.isRequired,
};

function RoleRoute({ children, allowedRoles = [], requiredPermission = '' }) {
  const { currentUser, loading, otpVerified, otpSessionReady } = useAuth();
  const location = useLocation();

  if (BYPASS_AUTH_ENABLED) {
    return children;
  }

  if (loading) {
    return null;
  }

  if (!otpSessionReady) {
    return null;
  }

  if (!currentUser) {
    return <Navigate to={getLoginRouteForPath(location.pathname)} replace />;
  }

  if (!otpVerified) {
    return <Navigate to="/otp" replace />;
  }

  if (isForceResetRequired(currentUser) && location.pathname !== '/force-password-reset') {
    return <Navigate to="/force-password-reset" replace />;
  }

  if (!allowedRoles.includes(currentUser.role)) {
    return <Navigate to={getDefaultAuthedRoute(currentUser)} replace />;
  }

  if (requiredPermission) {
    const permissionMap = currentUser?.permissions;
    const hasPermissionFromMap = Boolean(
      permissionMap &&
      typeof permissionMap === 'object' &&
      (permissionMap?.all === true || permissionMap?.[requiredPermission] === true)
    );

    const rolePermissions = ROLE_PERMISSION_FALLBACK[currentUser.role] || [];
    const hasPermissionFromRole =
      rolePermissions.includes('*') || rolePermissions.includes(requiredPermission);

    if (!hasPermissionFromMap && !hasPermissionFromRole && currentUser.role !== 'Super Admin') {
      return <Navigate to={getDefaultAuthedRoute(currentUser)} replace />;
    }
  }

  return children;
}

RoleRoute.propTypes = {
  children: PropTypes.node.isRequired,
  allowedRoles: PropTypes.arrayOf(PropTypes.string),
  requiredPermission: PropTypes.string,
};

function Layout() {
  useSmartNotifications();
  const location = useLocation();
  const isAuthPage = location.pathname === '/' || location.pathname === '/user-login' || location.pathname === '/forgetpass' || location.pathname === '/otp' || location.pathname === '/reset-password' || location.pathname === '/force-password-reset';

  return (
    <div className="app-container">
      {!isAuthPage && (
        <Suspense fallback={null}>
          <TopNavigationBar />
        </Suspense>
      )}
      <main className="main-content">
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<PublicOnlyRoute><Signin /></PublicOnlyRoute>} />
            <Route path="/user-login" element={<PublicOnlyRoute><Signin portalMode="user" /></PublicOnlyRoute>} />
            <Route path="/otp" element={<Otp />} />
            <Route path="/forgetpass" element={<PublicOnlyRoute><Forgetpass /></PublicOnlyRoute>} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/force-password-reset" element={<ProtectedRoute><ForcePasswordReset /></ProtectedRoute>} />
            <Route path="/dashboard"     element={<RoleRoute allowedRoles={["Admin", "Super Admin"]}><Dashboard /></RoleRoute>} />
            <Route path="/alerts"        element={<RoleRoute allowedRoles={["Admin", "Super Admin"]}><Alerts /></RoleRoute>} />
            <Route path="/incidents"     element={<RoleRoute allowedRoles={["Admin", "Super Admin"]}><Incidents /></RoleRoute>} />
            <Route path="/analytics"     element={<RoleRoute allowedRoles={["Admin", "Super Admin"]}><Analytics /></RoleRoute>} />
            <Route path="/devices"       element={<RoleRoute allowedRoles={["Admin", "Super Admin"]} requiredPermission="devices.manage"><Devices /></RoleRoute>} />
            <Route path="/maintenance"   element={<RoleRoute allowedRoles={["Admin", "Super Admin"]}><Maintenance /></RoleRoute>} />
            <Route path="/reports"       element={<RoleRoute allowedRoles={["Admin", "Super Admin"]}><Reports /></RoleRoute>} />
            <Route path="/security"      element={<RoleRoute allowedRoles={["Admin", "Super Admin"]}><Security /></RoleRoute>} />
            <Route path="/sensors"       element={<RoleRoute allowedRoles={["Admin", "Super Admin"]}><Sensors /></RoleRoute>} />
            <Route path="/settings"      element={<RoleRoute allowedRoles={["Admin", "Super Admin"]}><Settings /></RoleRoute>} />
            <Route path="/users"         element={<RoleRoute allowedRoles={["Admin", "Super Admin"]} requiredPermission="users.manage"><Users /></RoleRoute>} />
            <Route path="/notifications" element={<RoleRoute allowedRoles={["Admin", "Super Admin"]}><Notifications /></RoleRoute>} />
            {/* Profile is accessible to ALL authenticated users — do NOT wrap in RoleRoute */}
            <Route path="/profile"       element={<ProtectedRoute><Profile /></ProtectedRoute>} />
            <Route path="/support"       element={<ProtectedRoute><Support /></ProtectedRoute>} />
            <Route path="/user-support"  element={<ProtectedRoute><UserSupport /></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
      {!isAuthPage && (
        <Suspense fallback={null}>
          <Footer />
        </Suspense>
      )}
    </div>
  );
}

function App() {
  return (
    <Router>
      <Layout />
    </Router>
  )
}

export default App
