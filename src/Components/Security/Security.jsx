import React, { useEffect, useState } from "react";
import {
  Users,
  Activity,
  AlertTriangle,
  Shield,
  CheckCircle,
  XCircle,
  Edit2,
  RefreshCw,
  EyeOff,
  Settings,
  AlertCircle,
  Clock,
  Check,
  X,
  Search,
  Download,
  Bell,
  Menu,
  ChevronLeft,
  ChevronRight,
  LogOut,
  FileText,
  ChevronDown,
  Loader2,
} from "lucide-react";
import { useData } from "../../context/DataContext";
import { useAuth } from "../../context/AuthContext";
import { ref, update } from "firebase/database";
import { database } from "../../firebase";

// Stats are computed dynamically from DataContext

const ROUTE_ACCESS = {
  Devices: { superAdmin: true, admin: true, user: true },
  Sensors: { superAdmin: true, admin: true, user: true },
  Alerts: { superAdmin: true, admin: true, user: true },
  Reports: { superAdmin: true, admin: true, user: false },
  Analytics: { superAdmin: true, admin: true, user: true },
  Users: { superAdmin: true, admin: true, user: false },
  Security: { superAdmin: true, admin: true, user: false },
  Settings: { superAdmin: true, admin: true, user: false },
  Support: { superAdmin: true, admin: true, user: true },
};

const permissionsData = Object.entries(ROUTE_ACCESS).map(([resource, access]) => ({
  resource,
  ...access,
}));

const LOGS_PER_PAGE = 5;

// --- Sub-Components ---

const SectionHeader = ({ title, subtitle, icon: Icon }) => (
  <div className="mb-6 flex items-start justify-between">
    <div>
      <h3 className="text-xl font-bold text-gray-900">{title}</h3>
      <p className="text-sm text-gray-500 mt-1">{subtitle}</p>
    </div>
    {Icon && <Icon className="w-5 h-5 text-blue-500" />}
  </div>
);

const ToggleSwitch = ({ checked, onToggle, disabled = false }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={() => onToggle?.(!checked)}
    className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors ${checked ? "bg-blue-600" : "bg-gray-300"} ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
  >
    <div
      className={`bg-white w-4 h-4 rounded-full shadow-md transform duration-300 ease-in-out ${checked ? "translate-x-6" : ""}`}
    ></div>
  </button>
);

const StatusBadge = ({ status }) => {
  const isActive = status?.toLowerCase() === "active";
  const styles = isActive
    ? "bg-green-100 text-green-700 border-green-200"
    : "bg-gray-100 text-gray-600 border-gray-200";
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-medium border ${styles}`}>
      {isActive ? "Active" : status}
    </span>
  );
};

const RoleBadge = ({ role }) => {
  let styles = "bg-gray-100 text-gray-700 border-gray-200";
  if (role === "Super Admin")
    styles = "bg-purple-100 text-purple-700 border-purple-200";
  if (role === "Admin") styles = "bg-blue-50 text-blue-700 border-blue-200";

  return (
    <span
      className={`px-2 py-0.5 rounded text-xs font-medium border ${styles}`}
    >
      {role}
    </span>
  );
};

// --- Main Component ---

function Security() {
  const { users, alerts, activities = [], auditLogs = [], updateUser, settings } = useData();
  const { currentUser, sendResetPasswordLink, toggleTwoFactorAuth } = useAuth();

  // Compute real stats from Firebase data
  const statsData = [
    {
      title: "TOTAL ADMIN USERS",
      value: String(users.length),
      icon: Users,
      trend: null,
      color: "text-blue-600",
      bgIcon: "text-gray-400",
    },
    {
      title: "ACTIVE USERS",
      value: String(users.filter(u => u.status?.toLowerCase() === "active").length),
      icon: Activity,
      trend: null,
      color: "text-green-600",
      bgIcon: "text-gray-400",
    },
    {
      title: "DISABLED USERS",
      value: String(users.filter(u => u.status?.toLowerCase() === "disabled").length),
      icon: AlertTriangle,
      trend: null,
      trendColor: "text-red-500",
      color: "text-orange-600",
      bgIcon: "text-gray-400",
    },
    {
      title: "SECURITY ALERTS",
      value: String(alerts.filter(a => a.status === "New").length),
      icon: Shield,
      trend: null,
      color: "text-red-600",
      bgIcon: "text-gray-400",
    },
  ];

  const [passwordExpiration, setPasswordExpiration] = useState(90);
  const [sessionTimeout, setSessionTimeout] = useState(30);
  const [enforceStrongPasswords, setEnforceStrongPasswords] = useState(true);
  const [mfaRequired, setMfaRequired] = useState(Boolean(currentUser?.loginOtpEnabled));
  const [limitConcurrentSessions, setLimitConcurrentSessions] = useState(true);
  const [savingSecurityControls, setSavingSecurityControls] = useState(false);
  const [logFilter, setLogFilter] = useState("All Events");
  const [logSearch, setLogSearch] = useState("");
    useEffect(() => {
      const systemSettings = settings?.system || settings || {};
      const securityPolicy = systemSettings.securityPolicy || {};

      const expirationCandidate = Number(systemSettings.passwordExpirationDays);
      const timeoutCandidate = Number(systemSettings.sessionTimeoutMinutes);

      if (Number.isFinite(expirationCandidate) && expirationCandidate > 0) {
        setPasswordExpiration(expirationCandidate);
      }

      if (Number.isFinite(timeoutCandidate) && timeoutCandidate > 0) {
        setSessionTimeout(timeoutCandidate);
      }

      setEnforceStrongPasswords(securityPolicy.enforceStrongPasswords !== false);
      setLimitConcurrentSessions(securityPolicy.limitConcurrentSessions !== false);
    }, [settings]);

    useEffect(() => {
      setMfaRequired(Boolean(currentUser?.loginOtpEnabled));
    }, [currentUser?.loginOtpEnabled]);

  const [activeDropdown, setActiveDropdown] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [securityMessage, setSecurityMessage] = useState("");

  const formatTimestamp = (value) => {
    const numeric = Number(value || 0);
    if (!numeric) return 'Unknown';
    const millis = numeric > 1e12 ? numeric : numeric * 1000;
    return new Date(millis).toLocaleString();
  };

  const securityAlertFeed = alerts
    .slice(0, 5)
    .map((alert) => ({
      id: alert.id || alert.firebaseKey,
      message: alert.triggerReason || alert.message || 'Security alert detected.',
      severity: String(alert.severity || 'Info'),
      status: String(alert.status || 'New'),
      createdAt: alert.createdAt || alert.triggeredAt,
    }));

  const securityLogs = [...activities
    .map((activity) => ({
      id: activity.id || activity.firebaseKey,
      type:
        String(activity.type || "").toLowerCase().includes("login")
          ? "Login"
          : String(activity.type || "").toLowerCase().includes("logout")
            ? "Logout"
            : String(activity.message || "").toLowerCase().includes("failed")
              ? "Failed Login"
              : String(activity.type || "System"),
      user: activity.user || "System",
      ip: activity.ip || "N/A",
      time: activity.timestamp ? new Date(Number(activity.timestamp)).toLocaleString() : "Unknown",
      status: String(activity.status || "").toLowerCase() === "failed" ? "failed" : "success",
      sortTime: Number(activity.timestamp || activity.createdAt || 0),
      detail: String(activity.message || ""),
    })),
    ...auditLogs.map((log) => ({
      id: log.id || log.firebaseKey,
      type: String(log.eventType || "Audit Event"),
      user: log.actorName || log.actorEmail || "System",
      ip: String(log?.metadata?.ip || "N/A"),
      time: log.createdAt ? new Date(Number(log.createdAt) * 1000).toLocaleString() : "Unknown",
      status: String(log.severity || "info").toLowerCase() === "critical" || String(log.severity || "").toLowerCase() === "warning" ? "failed" : "success",
      sortTime: Number(log.createdAt || 0),
      detail: String(log.message || ""),
    }))]
    .filter((entry) => {
      const normalizedFilter = String(logFilter || "").toLowerCase();
      if (normalizedFilter === "all events") return true;

      const type = String(entry.type || "").toLowerCase();
      const detail = String(entry.detail || "").toLowerCase();
      return type.includes(normalizedFilter) || detail.includes(normalizedFilter);
    })
    .filter((entry) => {
      const q = String(logSearch || "").trim().toLowerCase();
      if (!q) return true;

      return String(entry.type || "").toLowerCase().includes(q)
        || String(entry.user || "").toLowerCase().includes(q)
        || String(entry.ip || "").toLowerCase().includes(q)
        || String(entry.detail || "").toLowerCase().includes(q);
    })
    .sort((a, b) => Number(b.sortTime || 0) - Number(a.sortTime || 0));

  const exportSecurityLogsCsv = () => {
    if (securityLogs.length === 0) return;

    const rows = [
      ['Event Type', 'User', 'IP Address', 'Timestamp', 'Status', 'Detail'],
      ...securityLogs.map((log) => [
        log.type || '',
        log.user || '',
        log.ip || '',
        log.time || '',
        log.status || '',
        log.detail || '',
      ]),
    ];

    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `security-logs-${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const totalLogPages = Math.max(1, Math.ceil(securityLogs.length / LOGS_PER_PAGE));
  const logStartIndex = (currentPage - 1) * LOGS_PER_PAGE;
  const paginatedSecurityLogs = securityLogs.slice(logStartIndex, logStartIndex + LOGS_PER_PAGE);

  const handleResetPassword = async (user) => {
    if (!user?.email) {
      setSecurityMessage('Selected user has no email address.');
      return;
    }

    const role = currentUser?.role;
    if (role !== 'Super Admin' && role !== 'Admin') {
      setSecurityMessage('You do not have permission to reset passwords from this page.');
      return;
    }

    try {
      await sendResetPasswordLink(user.email);
      setSecurityMessage(`Password reset link sent to ${user.email}.`);
    } catch (error) {
      setSecurityMessage(error?.message || 'Unable to send password reset link right now.');
    }
  };

  const handleToggleUserStatus = async (user) => {
    if (!user?.id) return;
    const nextStatus = String(user.status || '').toLowerCase() === 'active' ? 'Disabled' : 'Active';

    try {
      await updateUser(user.id, { status: nextStatus });
      setSecurityMessage(`${user.name || user.email || user.id} is now ${nextStatus}.`);
    } catch (error) {
      setSecurityMessage(error?.message || 'Unable to update user status right now.');
    }
  };

  const handleSaveSecurityControls = async () => {
    if (!currentUser?.uid) {
      setSecurityMessage('Sign in to update security controls.');
      return;
    }

    if (!["Admin", "Super Admin"].includes(currentUser?.role)) {
      setSecurityMessage('Only Admin or Super Admin can update security controls.');
      return;
    }

    setSavingSecurityControls(true);

    try {
      const systemSettings = settings?.system || settings || {};
      const currentSecurityPolicy = systemSettings.securityPolicy || {};

      await update(ref(database, 'settings/system'), {
        passwordExpirationDays: Number(passwordExpiration),
        sessionTimeoutMinutes: Number(sessionTimeout),
        securityPolicy: {
          ...currentSecurityPolicy,
          enforceStrongPasswords,
          limitConcurrentSessions,
        },
        updatedAt: Math.floor(Date.now() / 1000),
        _syncOrigin: 'web',
        updatedBy: 'web',
      });

      if (typeof toggleTwoFactorAuth === 'function' && mfaRequired !== Boolean(currentUser?.loginOtpEnabled)) {
        await toggleTwoFactorAuth(mfaRequired);
      }

      setSecurityMessage('Security controls updated successfully.');
    } catch (error) {
      setSecurityMessage(error?.message || 'Unable to save security controls right now.');
    } finally {
      setSavingSecurityControls(false);
    }
  };

  React.useEffect(() => {
    const handleClickOutside = () => setActiveDropdown(null);
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [logFilter, logSearch]);

  React.useEffect(() => {
    if (currentPage > totalLogPages) {
      setCurrentPage(totalLogPages);
    }
  }, [currentPage, totalLogPages]);

  return (
    <div className=" min-h-screen bg-gray-50 font-sans text-slate-800">
      {/* Page Header */}
      <main className="max-w-[1600px] mx-auto px-6 py-8 pb-32">
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-slate-900">Security</h2>
          <p className="text-slate-500 mt-2">
            Manage access control, authentication, and system security protocols
          </p>
        </div>

        {securityMessage && (
          <div className="mb-6 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
            {securityMessage}
          </div>
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {statsData.map((stat, idx) => (
            <div
              key={idx}
              className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm flex flex-col justify-between h-32"
            >
              <div className="flex justify-between items-start">
                <span className="text-xs font-bold text-gray-400 tracking-wider">
                  {stat.title}
                </span>
                <stat.icon className={`w-5 h-5 ${stat.bgIcon}`} />
              </div>
              <div>
                <div className={`text-3xl font-bold ${stat.color}`}>
                  {stat.value}
                </div>
                {stat.trend && (
                  <div
                    className={`text-xs font-medium mt-1 ${stat.trendColor}`}
                  >
                    {stat.trend}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Roles & Permissions */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-8">
          <SectionHeader
            title="Roles & Permissions"
            subtitle="Define access levels and permissions for each role"
            icon={Shield}
          />

          {/* Role Tabs */}
          <div className="mb-6">
            <h4 className="text-sm font-semibold text-gray-900 mb-3">
              System Roles
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex justify-between items-center p-3 rounded-lg border border-purple-200 bg-purple-50 cursor-pointer">
                <span className="font-medium text-purple-700">Super Admin</span>
                <Edit2 className="w-4 h-4 text-purple-400" />
              </div>
              <div className="flex justify-between items-center p-3 rounded-lg border border-gray-200 bg-blue-50 cursor-pointer hover:border-blue-200">
                <span className="font-medium text-blue-700">Admin</span>
                <Edit2 className="w-4 h-4 text-blue-400" />
              </div>
              <div className="flex justify-between items-center p-3 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer hover:border-gray-300">
                <span className="font-medium text-gray-700">User</span>
                <Edit2 className="w-4 h-4 text-gray-400" />
              </div>
            </div>
          </div>

          {/* Matrix Table */}
          <div>
            <h4 className="text-sm font-semibold text-gray-900 mb-3">
              Permissions Matrix
            </h4>
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 text-gray-500 font-medium border-b border-gray-200">
                  <tr>
                    <th className="px-6 py-3 uppercase text-xs tracking-wider">
                      Resource
                    </th>
                    <th className="px-6 py-3 uppercase text-xs tracking-wider text-center">
                      Super Admin
                    </th>
                    <th className="px-6 py-3 uppercase text-xs tracking-wider text-center">
                      Admin
                    </th>
                    <th className="px-6 py-3 uppercase text-xs tracking-wider text-center">
                      User
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {permissionsData.map((row, idx) => (
                    <tr key={idx} className="hover:bg-gray-50">
                      <td className="px-6 py-3 font-medium text-gray-900">
                        {row.resource}
                      </td>
                      <td className="px-6 py-3 text-center">
                        <div className="flex justify-center">
                          {row.superAdmin ? (
                            <CheckCircle className="w-5 h-5 text-green-500" />
                          ) : (
                            <XCircle className="w-5 h-5 text-gray-300" />
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-3 text-center">
                        <div className="flex justify-center">
                          {row.admin ? (
                            <CheckCircle className="w-5 h-5 text-green-500" />
                          ) : (
                            <XCircle className="w-5 h-5 text-gray-300" />
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-3 text-center">
                        <div className="flex justify-center">
                          {row.user ? (
                            <CheckCircle className="w-5 h-5 text-green-500" />
                          ) : (
                            <XCircle className="w-5 h-5 text-gray-300" />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
          {/* User Access */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
            <SectionHeader
              title="User Access"
              subtitle="Manage user roles and access levels"
              icon={Users}
            />
            <div className="space-y-4">
              {users.map((user) => (
                <div
                  key={user.id}
                  className="border border-gray-200 rounded-lg p-4 hover:shadow-sm transition-shadow"
                >
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <h4 className="font-bold text-gray-900">{user.name}</h4>
                      <p className="text-xs text-gray-500 mb-2">{user.email}</p>
                      <div className="flex gap-2">
                        <RoleBadge role={user.role} />
                        <StatusBadge status={user.status} />
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="block text-lg font-bold text-gray-900">
                        {user.assignedDevicesCount || 0}
                      </span>
                      <span className="text-xs text-gray-500">Devices</span>
                    </div>
                  </div>
                  <div className="flex gap-2 mt-4">
                    <button className="flex-1 flex items-center justify-center gap-2 px-3 py-1.5 border border-gray-200 rounded text-xs font-medium text-gray-700 hover:bg-gray-50">
                      <Edit2 className="w-3 h-3" /> {user.role}
                    </button>
                    <button
                      onClick={() => handleResetPassword(user)}
                      className="flex-1 flex items-center justify-center gap-2 px-3 py-1.5 border border-gray-200 rounded text-xs font-medium text-gray-700 hover:bg-gray-50"
                    >
                      <RefreshCw className="w-3 h-3" /> Reset Password
                    </button>
                    <button
                      onClick={() => handleToggleUserStatus(user)}
                      className="p-1.5 border border-red-200 rounded text-red-500 hover:bg-red-50"
                      title={user.status === "Active" ? "Disable user" : "Enable user"}
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Authentication Settings */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 h-fit">
            <SectionHeader
              title="Authentication Settings"
              subtitle="Configure security and session policies"
              icon={Settings}
            />

            <div className="space-y-6">
              {/* Strong Password */}
              <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-100">
                <div>
                  <h4 className="text-sm font-medium text-gray-900">
                    Enforce Strong Password Policy
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    Require minimum 8 characters, special symbols
                  </p>
                </div>
                <ToggleSwitch checked={enforceStrongPasswords} onToggle={setEnforceStrongPasswords} />
              </div>

              {/* Password Expiration */}
              <div className="p-4 bg-gray-50 rounded-lg border border-gray-100">
                <div className="flex justify-between items-center mb-2">
                  <div>
                    <h4 className="text-sm font-medium text-gray-900">
                      Password Expiration
                    </h4>
                    <p className="text-xs text-gray-500">
                      Force password change after set days
                    </p>
                  </div>
                  <span className="text-sm font-bold text-blue-600">
                    {passwordExpiration} days
                  </span>
                </div>
                <input
                  type="range"
                  min="30"
                  max="180"
                  value={passwordExpiration}
                  onChange={(e) =>
                    setPasswordExpiration(Number(e.target.value))
                  }
                  className="w-full h-2 bg-gray-200 rounded-full appearance-none cursor-pointer accent-blue-600"
                />
              </div>

              {/* Session Timeout */}
              <div className="p-4 bg-gray-50 rounded-lg border border-gray-100">
                <div className="flex justify-between items-center mb-2">
                  <div>
                    <h4 className="text-sm font-medium text-gray-900">
                      Session Timeout Duration
                    </h4>
                    <p className="text-xs text-gray-500">
                      Auto logout after inactivity
                    </p>
                  </div>
                  <span className="text-sm font-bold text-blue-600">
                    {sessionTimeout} min
                  </span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="120"
                  value={sessionTimeout}
                  onChange={(e) => setSessionTimeout(Number(e.target.value))}
                  className="w-full h-2 bg-gray-200 rounded-full appearance-none cursor-pointer accent-blue-600"
                />
              </div>

              {/* MFA */}
              <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-100">
                <div>
                  <h4 className="text-sm font-medium text-gray-900">
                    Multi-Factor Authentication (MFA)
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    Require additional verification for login
                  </p>
                </div>
                <ToggleSwitch checked={mfaRequired} onToggle={setMfaRequired} />
              </div>

              {/* Concurrent Sessions */}
              <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-100">
                <div>
                  <h4 className="text-sm font-medium text-gray-900">
                    Limit Concurrent Sessions
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    Allow only one active session per user
                  </p>
                </div>
                <ToggleSwitch checked={limitConcurrentSessions} onToggle={setLimitConcurrentSessions} />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={handleSaveSecurityControls}
                  disabled={savingSecurityControls}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {savingSecurityControls ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {savingSecurityControls ? 'Saving...' : 'Save Security Controls'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Security Alerts */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-8">
          <div className="flex justify-between items-start mb-6">
            <SectionHeader
              title="Security Alerts"
              subtitle="Recent security events requiring attention"
              icon={null} // Icon is handled by warning icon on right in image
            />
            <AlertTriangle className="w-5 h-5 text-orange-500" />
          </div>

          <div className="space-y-4">
            {securityAlertFeed.length === 0 ? (
              <div className="rounded-lg border border-dashed border-gray-200 px-4 py-8 text-center text-sm text-gray-500">
                No live security alerts yet.
              </div>
            ) : (
              securityAlertFeed.map((alert) => {
                const normalizedSeverity = String(alert.severity || 'Info').toLowerCase();
                const isCritical = normalizedSeverity === 'critical';
                const isWarning = normalizedSeverity === 'warning';
                const toneClass = isCritical
                  ? 'bg-red-50 border-red-100'
                  : isWarning
                    ? 'bg-orange-50 border-orange-100'
                    : 'bg-blue-50 border-blue-100';
                const iconClass = isCritical
                  ? 'bg-red-100 text-red-600'
                  : isWarning
                    ? 'bg-orange-100 text-orange-600'
                    : 'bg-blue-100 text-blue-600';
                const badgeClass = isCritical
                  ? 'bg-red-200 text-red-800'
                  : isWarning
                    ? 'bg-orange-200 text-orange-800'
                    : 'bg-blue-200 text-blue-800';

                return (
                  <div key={alert.id} className={`border rounded-lg p-4 ${toneClass}`}>
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex gap-3">
                        <div className={`p-2 rounded-lg h-fit ${iconClass}`}>
                          <AlertTriangle className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="font-bold text-gray-900">{alert.message}</h4>
                          <div className="flex items-center gap-1 text-xs text-gray-500 mt-1">
                            <Clock className="w-3 h-3" />
                            <span>{formatTimestamp(alert.createdAt)}</span>
                          </div>
                        </div>
                      </div>
                      <span className={`text-xs font-bold px-2 py-1 rounded uppercase ${badgeClass}`}>
                        {alert.severity}
                      </span>
                    </div>
                    <div className="ml-12 mt-2">
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <CheckCircle className="w-4 h-4 text-green-600" />
                        <span className="font-medium text-gray-900">Status</span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1 pl-6">{alert.status}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Security Activity Logs */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
          <div className="flex justify-between items-center mb-6">
            <SectionHeader
              title="Security Activity Logs"
              subtitle="Complete audit trail of security events and access changes"
            />
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(event) => setLogSearch(event.target.value)}
                  placeholder="Search logs..."
                  className="h-10 w-52 rounded-lg border border-gray-200 pl-9 pr-3 text-sm text-gray-700 outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button
                onClick={exportSecurityLogsCsv}
                disabled={securityLogs.length === 0}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                Export CSV
              </button>
              <div className="relative">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveDropdown(
                    activeDropdown === "logFilter" ? null : "logFilter",
                  );
                }}
                className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors"
              >
                {logFilter}
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${activeDropdown === "logFilter" ? "rotate-180" : ""}`}
                />
              </button>
              {activeDropdown === "logFilter" && (
                <div className="absolute right-0 top-12 w-48 bg-white rounded-xl shadow-xl border border-gray-200 z-30 p-1.5">
                  {[
                    "All Events",
                    "Login",
                    "Logout",
                    "Failed Login",
                    "Permission Change",
                  ].map((option) => (
                    <button
                      key={option}
                      onClick={(e) => {
                        e.stopPropagation();
                        setLogFilter(option);
                        setActiveDropdown(null);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 rounded-lg transition-colors text-left"
                    >
                      {option}
                    </button>
                  ))}
                </div>
              )}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-white text-gray-500 font-medium border-b border-gray-100">
                <tr>
                  <th className="px-4 py-3 uppercase text-xs tracking-wider">
                    Event Type
                  </th>
                  <th className="px-4 py-3 uppercase text-xs tracking-wider">
                    User
                  </th>
                  <th className="px-4 py-3 uppercase text-xs tracking-wider">
                    IP Address
                  </th>
                  <th className="px-4 py-3 uppercase text-xs tracking-wider">
                    Timestamp
                  </th>
                  <th className="px-4 py-3 uppercase text-xs tracking-wider">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {paginatedSecurityLogs.length > 0 ? paginatedSecurityLogs.map((log, idx) => (
                  <tr key={idx} className="hover:bg-gray-50">
                    <td className="px-4 py-4 font-medium text-gray-900">
                      {log.type}
                    </td>
                    <td className="px-4 py-4 text-gray-600">{log.user}</td>
                    <td className="px-4 py-4 text-gray-500 font-mono text-xs flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full border border-gray-400"></span>
                      {log.ip}
                    </td>
                    <td className="px-4 py-4 text-gray-500">
                      <div className="flex items-center gap-2">
                        <Clock className="w-3 h-3" />
                        {log.time}
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-bold border flex items-center gap-1 w-fit ${
                          log.status === "success"
                            ? "bg-green-50 text-green-700 border-green-200"
                            : "bg-red-50 text-red-700 border-red-200"
                        }`}
                      >
                        {log.status === "success" ? (
                          <CheckCircle className="w-3 h-3" />
                        ) : (
                          <XCircle className="w-3 h-3" />
                        )}
                        {log.status === "success" ? "SUCCESS" : "FAILED"}
                      </span>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan="5" className="px-4 py-8 text-center text-gray-500">
                      No security activity logs available yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between mt-6 pt-4 border-t border-gray-100">
            <span className="text-sm text-gray-500">
              Showing <span className="font-bold text-gray-900">{securityLogs.length === 0 ? 0 : logStartIndex + 1}</span> to{" "}
              <span className="font-bold text-gray-900">{Math.min(logStartIndex + LOGS_PER_PAGE, securityLogs.length)}</span> of{" "}
              <span className="font-bold text-gray-900">{securityLogs.length}</span> logs
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1 border border-gray-200 rounded text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50"
              >
                Previous
              </button>
              {Array.from({ length: totalLogPages }, (_, index) => index + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`px-3 py-1 rounded text-sm ${currentPage === page ? "bg-blue-600 text-white hover:bg-blue-700" : "border border-gray-200 text-gray-600 hover:bg-gray-50"}`}
                >
                  {page}
                </button>
              ))}
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalLogPages, p + 1))}
                disabled={currentPage === totalLogPages}
                className="px-3 py-1 border border-gray-200 rounded text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default Security;
