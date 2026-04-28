import React, { useState, useEffect, useMemo } from "react";
import { 
  Activity, 
  Menu, 
  ChevronDown, 
  Search, 
  Bell, 
  LayoutDashboard, 
  AlertCircle, 
  BarChart3, 
  Tablet, 
  FileText, 
  ShieldAlert, 
  ClipboardList,
  Wrench,
  Cpu, 
  Settings, 
  Users, 
  LifeBuoy,
  User,
  LogOut,
  AlertTriangle,
  Info,
  Clock,
  CheckCircle,
  Moon,
  Sun
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useData } from "../context/DataContext";
import { ref, onValue } from "firebase/database";
import { database } from "../firebase";
import { getPresenceEmojiMeta, resolvePresenceEmoji } from "../utils/presenceStatus";
import customLogo from "../../WhatsApp_Image_2026-04-01_at_11.53.27_PM-removebg-preview.png";

const severityColor = { Critical: '#ef4444', Warning: '#f59e0b', Info: '#3b82f6' };
const SAFE_INTERNAL_ROUTES = new Set([
  '/dashboard',
  '/alerts',
  '/incidents',
  '/analytics',
  '/devices',
  '/maintenance',
  '/reports',
  '/security',
  '/sensors',
  '/users',
  '/settings',
  '/user-support',
  '/support',
  '/user-home',
  '/profile',
  '/notifications',
]);

const toEpochMs = (value) => {
  const numeric = Number(value || 0);
  if (!numeric) return 0;
  return numeric > 1e12 ? numeric : numeric * 1000;
};

const getTimeAgo = (ts) => {
  const eventMs = toEpochMs(ts);
  if (!eventMs) return '';
  const diff = (Date.now() - eventMs) / 1000;
  if (diff < 60) return `${Math.floor(diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
};

function TopNavigationBar() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [avatarFailedSrc, setAvatarFailedSrc] = useState("");
  const [alerts, setAlerts] = useState([]);
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser, logout } = useAuth();
  const {
    users = [],
    devices = [],
    sensors = [],
    alerts: allAlerts = [],
    supportTickets = [],
    incidents = [],
    maintenanceTasks = [],
    hasPermission,
    updateAlertStatus,
    isNotificationRead,
    markNotificationRead,
    markNotificationsRead,
  } = useData();
  const { theme, toggleTheme } = useTheme();

  // ── Load real alerts from Firebase ──
  useEffect(() => {
    const alertsRef = ref(database, 'alerts');
    const unsub = onValue(alertsRef, (snap) => {
      const raw = snap.val() || {};
      const list = Object.entries(raw)
        .map(([key, val]) => ({ ...val, firebaseKey: key }))
        .sort((a, b) => toEpochMs(b.createdAt || b.updatedAt || b.triggeredAt) - toEpochMs(a.createdAt || a.updatedAt || a.triggeredAt))
        .slice(0, 8); // show latest 8 in dropdown
      setAlerts(list);
    });
    return () => unsub();
  }, []);

  const alertsUnreadCount = alerts.filter((alert) => {
    const normalizedStatus = String(alert?.status || '').toLowerCase();
    const isUnresolved = normalizedStatus === 'active' || normalizedStatus === 'new' || normalizedStatus === 'escalated';
    const read = isNotificationRead?.('alert', alert?.firebaseKey || alert?.id);
    return isUnresolved && !read;
  }).length;

  const ticketNotifications = useMemo(() => {
    const route = currentUser?.role === 'User' ? '/user-support' : '/support';

    return supportTickets
      .map((ticket) => ({
        key: ticket.firebaseKey || ticket.id,
        kind: 'ticket',
        id: ticket.id || ticket.firebaseKey,
        subject: ticket.subject || `Ticket ${ticket.id || ticket.firebaseKey}`,
        status: ticket.status || 'Open',
        priority: ticket.priority || 'Medium',
        createdAt: toEpochMs(ticket.createdAt || ticket.updatedAt),
        route,
      }))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 8);
  }, [supportTickets, currentUser?.role]);

  const notificationItems = useMemo(() => {
    const alertItems = alerts.map((alert) => ({
      kind: 'alert',
      key: alert.firebaseKey || alert.id,
      createdAt: toEpochMs(alert.createdAt || alert.updatedAt || alert.triggeredAt),
      payload: alert,
    }));

    const ticketItems = ticketNotifications.map((ticket) => ({
      kind: 'ticket',
      key: ticket.key,
      createdAt: Number(ticket.createdAt || 0),
      payload: ticket,
    }));

    return [...alertItems, ...ticketItems]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 8);
  }, [alerts, ticketNotifications]);

  const unreadTicketCount = ticketNotifications.filter((ticket) => {
    const normalizedStatus = String(ticket.status || '').toLowerCase();
    const isRead = isNotificationRead?.('ticket', ticket.key);
    return normalizedStatus !== 'resolved' && normalizedStatus !== 'closed' && !isRead;
  }).length;

  const unreadCount = alertsUnreadCount + unreadTicketCount;

  const markResolved = async (e, firebaseKey) => {
    e.stopPropagation();
    await updateAlertStatus(firebaseKey, 'Resolved');
    await markNotificationRead?.({ type: 'alert', id: firebaseKey });
  };

  const markTicketAsRead = async (ticketKey) => {
    if (!ticketKey) return;
    await markNotificationRead?.({ type: 'ticket', id: ticketKey });
  };

  const markAllAsRead = async (e) => {
    e.stopPropagation();
    const unreadAlertItems = alerts
      .filter((alert) => {
        const normalizedStatus = String(alert?.status || '').toLowerCase();
        const isUnresolved = normalizedStatus === 'active' || normalizedStatus === 'new' || normalizedStatus === 'escalated';
        return isUnresolved && !isNotificationRead?.('alert', alert?.firebaseKey || alert?.id);
      })
      .map((alert) => ({ type: 'alert', id: alert?.firebaseKey || alert?.id }));

    const unreadTicketItems = ticketNotifications
      .filter((ticket) => {
        const normalizedStatus = String(ticket.status || '').toLowerCase();
        const isRead = isNotificationRead?.('ticket', ticket.key);
        return normalizedStatus !== 'resolved' && normalizedStatus !== 'closed' && !isRead;
      })
      .map((ticket) => ({ type: 'ticket', id: ticket.key }));

    await markNotificationsRead?.([...unreadAlertItems, ...unreadTicketItems]);
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const activeRole = currentUser?.role || 'User';

    const includesQuery = (...values) => values.some((value) => String(value || '').toLowerCase().includes(q));
    const results = [];

    users.forEach((user) => {
      if (includesQuery(user.id, user.name, user.email, user.role)) {
        results.push({
          key: `user-${user.id}`,
          type: 'User',
          title: user.name || user.email || user.id,
          subtitle: user.email || user.role || 'User account',
          route: '/users',
        });
      }
    });

    devices.forEach((device) => {
      if (includesQuery(device.id, device.name, device.location, device.type)) {
        results.push({
          key: `device-${device.id}`,
          type: 'Device',
          title: device.name || device.id,
          subtitle: `${device.type || 'Device'} - ${device.location || 'Unknown location'}`,
          route: '/devices',
        });
      }
    });

    sensors.forEach((sensor) => {
      if (includesQuery(sensor.id, sensor.name, sensor.type, sensor.device, sensor.deviceName)) {
        results.push({
          key: `sensor-${sensor.id}`,
          type: 'Sensor',
          title: sensor.name || sensor.id,
          subtitle: `${sensor.type || 'Sensor'} - ${sensor.deviceName || sensor.device || 'Unknown device'}`,
          route: '/sensors',
        });
      }
    });

    allAlerts.forEach((alert) => {
      if (includesQuery(alert.id, alert.deviceId, alert.deviceName, alert.sensorId, alert.sensorType, alert.triggerReason, alert.message)) {
        results.push({
          key: `alert-${alert.firebaseKey || alert.id}`,
          type: 'Alert',
          title: alert.id || alert.firebaseKey,
          subtitle: alert.triggerReason || alert.message || 'Alert event',
          route: '/alerts',
        });
      }
    });

    supportTickets.forEach((ticket) => {
      if (includesQuery(ticket.id, ticket.subject, ticket.category, ticket.requesterName, ticket.requesterEmail)) {
        results.push({
          key: `ticket-${ticket.id || ticket.firebaseKey}`,
          type: 'Support',
          title: ticket.subject || `Ticket ${ticket.id || ticket.firebaseKey}`,
          subtitle: `${ticket.priority || 'Medium'} priority - ${ticket.status || 'Open'}`,
          route: activeRole === 'User' ? '/user-support' : '/support',
        });
      }
    });

    incidents.forEach((incident) => {
      if (includesQuery(incident.id, incident.title, incident.source, incident.owner, incident.status, incident.severity)) {
        results.push({
          key: `incident-${incident.id || incident.firebaseKey}`,
          type: 'Incident',
          title: incident.title || `Incident ${incident.id || incident.firebaseKey}`,
          subtitle: `${incident.status || 'Open'} - ${incident.severity || 'Warning'}`,
          route: '/incidents',
        });
      }
    });

    maintenanceTasks.forEach((task) => {
      if (includesQuery(task.id, task.deviceName, task.deviceId, task.taskType, task.assignedTo, task.status)) {
        results.push({
          key: `maintenance-${task.id || task.firebaseKey}`,
          type: 'Maintenance',
          title: `${task.taskType || 'Task'} - ${task.deviceName || task.deviceId || 'Device'}`,
          subtitle: `${task.status || 'Scheduled'} - ${task.priority || 'Medium'} priority`,
          route: '/maintenance',
        });
      }
    });

    return results.slice(0, 8);
  }, [searchQuery, users, devices, sensors, allAlerts, supportTickets, incidents, maintenanceTasks, currentUser?.role]);

  const openSearchResult = (result) => {
    const requestedRoute = String(result?.route || '').trim();
    const safeRoute = SAFE_INTERNAL_ROUTES.has(requestedRoute) ? requestedRoute : '/dashboard';

    setSearchQuery("");
    setIsSearchFocused(false);
    closeAll();
    navigate(safeRoute);
  };

  const menuItems = [
    { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, allowedRoles: ['Admin', 'Super Admin'] },
    { name: 'Alerts', path: '/alerts', icon: AlertCircle, allowedRoles: ['User', 'Admin', 'Super Admin'] },
    { name: 'Incidents', path: '/incidents', icon: ClipboardList, allowedRoles: ['Admin', 'Super Admin'] },
    { name: 'Analytics', path: '/analytics', icon: BarChart3, allowedRoles: ['User', 'Admin', 'Super Admin'] },
    { name: 'Devices', path: '/devices', icon: Tablet, allowedRoles: ['Admin', 'Super Admin'], requiredPermission: 'devices.manage' },
    { name: 'Maintenance', path: '/maintenance', icon: Wrench, allowedRoles: ['Admin', 'Super Admin'] },
    { name: 'Reports', path: '/reports', icon: FileText, allowedRoles: ['Admin', 'Super Admin'] },
    { name: 'Security', path: '/security', icon: ShieldAlert, allowedRoles: ['Admin', 'Super Admin'] },
    { name: 'Sensors', path: '/sensors', icon: Cpu, allowedRoles: ['User', 'Admin', 'Super Admin'] },
    { name: 'Users', path: '/users', icon: Users, allowedRoles: ['Admin', 'Super Admin'], requiredPermission: 'users.manage' },
    { name: 'Settings', path: '/settings', icon: Settings, allowedRoles: ['Admin', 'Super Admin'] },
    { name: 'My Support', path: '/user-support', icon: LifeBuoy, allowedRoles: ['User'], requiredPermission: 'support.create' },
    { name: 'Support', path: '/support', icon: LifeBuoy, allowedRoles: ['Admin', 'Super Admin'], requiredPermission: 'support.create' },
  ];

  const currentRole = currentUser?.role || 'User';
  const visibleMenuItems = menuItems.filter((item) => {
    const roleAllowed = !item.allowedRoles || item.allowedRoles.includes(currentRole);
    if (!roleAllowed) return false;

    if (!item.requiredPermission) return true;

    if (currentRole === 'Super Admin') return true;

    if (typeof hasPermission === 'function') {
      return hasPermission(item.requiredPermission);
    }

    return true;
  });

  const currentPage = visibleMenuItems.find(item => item.path === location.pathname)?.name || "Main Menu";
  const avatarUrl = currentUser?.photoUrl || '';
  const initials = (currentUser?.name || 'Admin User')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'AD';
  const currentPresenceEmoji = resolvePresenceEmoji({
    presenceEmoji: currentUser?.presenceEmoji,
    presenceStatus: currentUser?.presenceStatus,
    isOnline: currentUser?.isOnline,
    status: currentUser?.status,
    verificationPending: currentUser?.verificationPending,
  });
  const currentPresenceMeta = getPresenceEmojiMeta(currentPresenceEmoji);

  const handleLogout = async () => {
    await logout();
    setIsProfileOpen(false);
    navigate(currentRole === 'User' ? '/user-login' : '/');
  };

  const closeAll = () => {
    setIsMenuOpen(false);
    setIsProfileOpen(false);
    setIsNotifOpen(false);
    setIsSearchFocused(false);
  };

  return (
    <div className="font-sans text-slate-900 dark:text-white">
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-50 transition-colors">
        <div className="max-w-[1600px] mx-auto px-4 h-16 flex items-center justify-between">
          
          {/* LEFT: Logo & Menu */}
          <div className="flex items-center gap-4">
            <Link to="/dashboard" className="flex items-center gap-6 group">
              <img 
                src={customLogo} 
                alt="iPredict Logo" 
                className="h-16 w-16 object-contain scale-[1.8] sm:scale-[2.2] origin-center ml-2 transition-transform duration-500 group-hover:scale-[2] sm:group-hover:scale-[2.4] group-hover:rotate-3" 
              />
              <span className="font-bold text-xl tracking-tight transition-colors group-hover:text-blue-600 dark:group-hover:text-blue-400">
                iPredict <span className="text-slate-500 dark:text-slate-400 font-normal">Admin Panel</span>
              </span>
            </Link>

            <div className="relative ml-8">
              <button 
                onClick={() => { setIsMenuOpen(!isMenuOpen); setIsProfileOpen(false); setIsNotifOpen(false); }}
                className="flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-2 rounded-md text-sm font-medium text-slate-600 dark:text-slate-300 transition-colors"
              >
                <Menu className="w-4 h-4" /> 
                <span>{currentPage}</span>
                <ChevronDown className={`w-3 h-3 transition-transform ${isMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {isMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={closeAll} />
                  <div className="absolute top-full left-0 mt-1 w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl py-2 z-50 animate-in fade-in zoom-in duration-200">
                    {visibleMenuItems.length === 0 ? (
                      <div className="px-4 py-2 text-sm text-slate-500 dark:text-slate-400">
                        No available pages for this account.
                      </div>
                    ) : (
                      visibleMenuItems.map((item) => (
                        <Link
                          key={item.path}
                          to={item.path}
                          onClick={closeAll}
                          className={`flex items-center gap-3 px-4 py-2 text-sm transition-colors ${
                            location.pathname === item.path
                              ? 'bg-blue-50 dark:bg-slate-800 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <item.icon className={`w-4 h-4 ${location.pathname === item.path ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />
                          {item.name}
                        </Link>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* RIGHT: Search, Notifications, Profile */}
          <div className="flex items-center gap-4">
            <div className="relative hidden md:block">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => {
                  setTimeout(() => setIsSearchFocused(false), 120);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && searchResults.length > 0) {
                    event.preventDefault();
                    openSearchResult(searchResults[0]);
                  }
                }}
                placeholder="Search users, devices, sensors, alerts..."
                className="pl-9 pr-4 py-2 bg-slate-100 dark:bg-slate-800 border-none rounded-full text-sm w-48 lg:w-64 focus:ring-2 focus:ring-blue-500 outline-none transition-all dark:text-white"
              />

              {isSearchFocused && searchQuery.trim() && (
                <div className="absolute top-full left-0 mt-2 w-full min-w-[320px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl z-50 overflow-hidden">
                  {searchResults.length === 0 ? (
                    <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                      No matching results.
                    </div>
                  ) : (
                    searchResults.map((result) => (
                      <button
                        key={result.key}
                        onMouseDown={(event) => {
                          event.preventDefault();
                          openSearchResult(result);
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{result.title}</p>
                          <span className="text-[10px] uppercase tracking-wider bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300 px-2 py-0.5 rounded-full">
                            {result.type}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{result.subtitle}</p>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* ── THEME TOGGLE ── */}
            <button 
              onClick={toggleTheme}
              className="relative p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors text-slate-600 dark:text-slate-300"
            >
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            
            {/* ── NOTIFICATIONS BELL ── */}
            <div className="relative">
              <button
                onClick={() => { setIsNotifOpen(!isNotifOpen); setIsProfileOpen(false); setIsMenuOpen(false); }}
                className="relative p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors"
              >
                <Bell className="w-5 h-5 text-slate-600 dark:text-slate-300" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1.5 min-w-[16px] h-4 bg-red-500 rounded-full border-2 border-white flex items-center justify-center text-white text-[9px] font-bold px-0.5">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {isNotifOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={closeAll} />
                  <div className="absolute right-0 top-full mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl z-50 overflow-hidden"
                       style={{ maxHeight: '440px', display: 'flex', flexDirection: 'column' }}>
                    {/* Panel Header */}
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Notifications</p>
                        {unreadCount > 0 && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">{unreadCount} unread item{unreadCount !== 1 ? 's' : ''}</p>
                        )}
                      </div>
                      <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/40 px-2 py-0.5 rounded-full">
                        {notificationItems.length} latest
                      </span>
                    </div>

                    {/* Alert Items */}
                    <div className="overflow-y-auto flex-1">
                      {notificationItems.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-10 gap-2 text-slate-500 dark:text-slate-400">
                          <CheckCircle className="w-8 h-8 text-emerald-400" />
                          <p className="text-sm font-medium">All clear! No notifications.</p>
                        </div>
                      ) : (
                        notificationItems.map((item) => {
                          if (item.kind === 'ticket') {
                            const ticket = item.payload;
                            const isClosed = ['resolved', 'closed'].includes(String(ticket.status || '').toLowerCase());
                            const isRead = isNotificationRead?.('ticket', ticket.key);

                            return (
                              <div
                                key={`ticket-${ticket.key}`}
                                className="px-4 py-3 border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                                style={{ borderLeft: `3px solid ${isClosed || isRead ? (theme === 'dark' ? '#334155' : '#d1d5db') : '#2563eb'}`, opacity: isClosed || isRead ? 0.7 : 1 }}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5 mb-0.5">
                                      <LifeBuoy size={12} color="#2563eb" />
                                      <span className="text-xs font-semibold text-blue-600">Support Ticket</span>
                                      <span className="text-[10px] text-slate-500 bg-slate-100 dark:bg-slate-700 px-1.5 rounded-full">{ticket.priority}</span>
                                      {isClosed && <span className="text-[10px] text-emerald-600 font-semibold bg-emerald-50 dark:bg-emerald-900/30 px-1.5 rounded-full">{ticket.status}</span>}
                                    </div>
                                    <p className="text-xs text-slate-700 dark:text-slate-300 font-medium leading-snug line-clamp-2">
                                      {ticket.subject}
                                    </p>
                                    <div className="flex items-center gap-1 mt-1 text-slate-400 dark:text-slate-500">
                                      <Clock size={10} />
                                      <span className="text-[11px]">{getTimeAgo(ticket.createdAt)}</span>
                                    </div>
                                  </div>

                                  <button
                                    onClick={async () => {
                                      await markTicketAsRead(ticket.key);
                                      closeAll();
                                      navigate(ticket.route);
                                    }}
                                    className="text-[10px] text-blue-600 hover:text-blue-700 border border-blue-200 hover:border-blue-300 rounded-md px-1.5 py-0.5 transition-colors whitespace-nowrap mt-0.5 flex-shrink-0"
                                  >
                                    View
                                  </button>
                                </div>
                              </div>
                            );
                          }

                          const alert = item.payload;
                          const color = severityColor[alert.severity] || '#6b7280';
                          const isResolved = alert.status === 'Resolved';
                          const isRead = isNotificationRead?.('alert', alert.firebaseKey || alert.id);

                          return (
                            <div
                              key={`alert-${alert.firebaseKey || alert.id}`}
                              className="px-4 py-3 border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                              style={{ borderLeft: `3px solid ${isResolved || isRead ? (theme === 'dark' ? '#334155' : '#d1d5db') : color}`, opacity: isResolved || isRead ? 0.6 : 1 }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5 mb-0.5">
                                    {alert.severity === 'Critical' && <AlertTriangle size={12} color={color} />}
                                    {alert.severity === 'Warning'  && <AlertCircle size={12} color={color} />}
                                    {alert.severity === 'Info'     && <Info size={12} color={color} />}
                                    <span className="text-xs font-semibold" style={{ color }}>{alert.severity}</span>
                                    {isResolved && <span className="text-[10px] text-emerald-600 font-semibold bg-emerald-50 dark:bg-emerald-900/30 px-1.5 rounded-full">Resolved</span>}
                                  </div>
                                  <p className="text-xs text-slate-700 dark:text-slate-300 font-medium leading-snug line-clamp-2">
                                    {alert.message || alert.triggerReason || 'System notification'}
                                  </p>
                                  <div className="flex items-center gap-1 mt-1 text-slate-400 dark:text-slate-500">
                                    <Clock size={10} />
                                    <span className="text-[11px]">{getTimeAgo(alert.createdAt)}</span>
                                  </div>
                                </div>
                                {!isResolved && (
                                  <button
                                    onClick={(e) => markResolved(e, alert.firebaseKey)}
                                    className="text-[10px] text-slate-400 hover:text-emerald-600 border border-slate-200 dark:border-slate-700 hover:border-emerald-300 dark:hover:border-emerald-700 rounded-md px-1.5 py-0.5 transition-colors whitespace-nowrap mt-0.5 flex-shrink-0"
                                  >
                                    ✓ Resolve
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Footer */}
                    <div className="border-t border-slate-100 dark:border-slate-800 p-2 space-y-2">
                      <button
                        onClick={markAllAsRead}
                        disabled={unreadCount === 0}
                        className="w-full text-center text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 py-2 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Mark all as read
                      </button>
                      <button
                        onClick={() => { closeAll(); navigate('/notifications'); }}
                        className="w-full text-center text-sm font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800 py-2 rounded-lg transition-colors"
                      >
                        View all notifications →
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
            
            {/* ── PROFILE DROPDOWN ── */}
            <div className="relative">
              <div className="relative inline-flex">
                <button 
                  onClick={() => { setIsProfileOpen(!isProfileOpen); setIsNotifOpen(false); setIsMenuOpen(false); }}
                  className={`w-9 h-9 rounded-full overflow-hidden flex items-center justify-center font-medium text-sm cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 ${
                    avatarUrl && avatarFailedSrc !== avatarUrl
                      ? 'bg-slate-200 text-slate-700'
                      : 'bg-blue-600 hover:bg-blue-700 text-white'
                  }`}
                >
                  {avatarUrl && avatarFailedSrc !== avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt="Profile avatar"
                      className="w-full h-full object-cover"
                      onError={() => setAvatarFailedSrc(avatarUrl)}
                    />
                  ) : (
                    initials
                  )}
                </button>

                <span
                  className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full border border-white bg-white/95 shadow-[0_2px_10px_rgba(15,23,42,0.18)] text-[11px] leading-none flex items-center justify-center pointer-events-none"
                  title={`Status: ${currentPresenceMeta?.label || 'Custom emoji status'}`}
                  aria-label={`Status ${currentPresenceMeta?.label || 'emoji status'}`}
                >
                  {currentPresenceEmoji}
                </span>
              </div>

              {isProfileOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={closeAll} />
                  <div className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-50 animate-in fade-in zoom-in-95 duration-200 overflow-hidden">
                    {/* Header */}
                    <div className="px-5 py-4 bg-slate-50/50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{currentUser?.name || 'Admin User'}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{currentUser?.email || 'No email'}</div>
                    </div>
                    
                    {/* Menu Options */}
                    <div className="p-1.5 space-y-1">
                      <button
                        onClick={() => { closeAll(); navigate('/profile'); }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                      >
                        <User className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                        Profile Settings
                      </button>
                      <button
                        onClick={() => { closeAll(); navigate('/settings'); }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                      >
                        <Settings className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                        Account Preferences
                      </button>
                      
                      <div className="h-px bg-slate-100 dark:bg-slate-800 my-1 mx-2"></div>
                      
                      <button
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                      >
                        <LogOut className="w-4 h-4" />
                        Logout
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

          </div>
        </div>
      </header>
    </div>
  );
}

export default TopNavigationBar;