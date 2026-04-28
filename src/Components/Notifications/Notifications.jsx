import React, { useMemo, useState } from 'react';
import { Bell, CheckCircle, AlertTriangle, AlertCircle, Info, Clock, X, LifeBuoy, ArrowUpRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import './Notifications.css';

const severityMeta = {
  Critical: { color: '#ef4444', bg: '#fef2f2', border: '#fecaca', Icon: AlertTriangle },
  Warning:  { color: '#f59e0b', bg: '#fffbeb', border: '#fde68a', Icon: AlertCircle },
  Info:     { color: '#3b82f6', bg: '#eff6ff', border: '#bfdbfe', Icon: Info },
};

const toEpochMs = (value) => {
  const numeric = Number(value || 0);
  if (!numeric) return 0;
  return numeric > 1e12 ? numeric : numeric * 1000;
};

const getTimeAgo = (ts) => {
  if (!ts) return 'Unknown';
  const diff = (Date.now() - toEpochMs(ts)) / 1000;
  if (diff < 60) return `${Math.floor(diff)} sec ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
  return `${Math.floor(diff / 86400)} days ago`;
};

function Notifications() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const {
    alerts = [],
    supportTickets = [],
    isNotificationRead,
    markNotificationRead,
    markNotificationsRead,
    updateAlertStatus,
  } = useData();
  const [filter, setFilter] = useState('All');

  const ticketRoute = currentUser?.role === 'User' ? '/user-support' : '/support';

  const alertItems = useMemo(() => (
    alerts.map((alert) => {
      const key = alert.firebaseKey || alert.id;
      const status = String(alert.status || 'Active').toLowerCase();
      const resolved = status === 'resolved';
      const read = resolved || isNotificationRead?.('alert', key);

      return {
        kind: 'alert',
        key,
        createdAt: toEpochMs(alert.createdAt || alert.updatedAt || alert.triggeredAt),
        resolved,
        read,
        payload: alert,
      };
    })
  ), [alerts, isNotificationRead]);

  const ticketItems = useMemo(() => (
    supportTickets.map((ticket) => {
      const key = ticket.firebaseKey || ticket.id;
      const status = String(ticket.status || 'Open').toLowerCase();
      const resolved = status === 'resolved' || status === 'closed';
      const read = resolved || isNotificationRead?.('ticket', key);

      return {
        kind: 'ticket',
        key,
        createdAt: toEpochMs(ticket.createdAt || ticket.updatedAt),
        resolved,
        read,
        payload: ticket,
      };
    })
  ), [supportTickets, isNotificationRead]);

  const notificationItems = useMemo(() => (
    [...alertItems, ...ticketItems].sort((a, b) => b.createdAt - a.createdAt)
  ), [alertItems, ticketItems]);

  const unreadItems = useMemo(
    () => notificationItems.filter((item) => !item.resolved && !item.read),
    [notificationItems],
  );

  const unreadCount = unreadItems.length;

  const markResolved = async (firebaseKey) => {
    await updateAlertStatus(firebaseKey, 'Resolved');
    await markNotificationRead?.({ type: 'alert', id: firebaseKey });
  };

  const markItemRead = async (item) => {
    await markNotificationRead?.({ type: item.kind, id: item.key });
  };

  const markAllRead = async () => {
    if (unreadItems.length === 0) return;

    await markNotificationsRead?.(
      unreadItems.map((item) => ({ type: item.kind, id: item.key })),
    );
  };

  const filtered = useMemo(() => {
    if (filter === 'Unread') {
      return notificationItems.filter((item) => !item.resolved && !item.read);
    }

    if (filter === 'Resolved') {
      return notificationItems.filter((item) => item.resolved);
    }

    return notificationItems;
  }, [filter, notificationItems]);

  return (
    <div className="notif-page">
      {/* Header */}
      <div className="notif-header">
        <div className="notif-title-row">
          <Bell size={22} color="#2962ff" />
          <h1 className="notif-heading">Notifications</h1>
          {unreadCount > 0 && (
            <span className="notif-badge">{unreadCount} new</span>
          )}
        </div>
        <p className="notif-subheading">Real-time system alerts and events</p>
        <button
          onClick={markAllRead}
          disabled={unreadCount === 0}
          className="mt-3 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          Mark all as read
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="notif-filters">
        {['All', 'Unread', 'Resolved'].map(tab => (
          <button
            key={tab}
            className={`notif-filter-btn ${filter === tab ? 'active' : ''}`}
            onClick={() => setFilter(tab)}
          >
            {tab}
            {tab === 'All' && <span className="filter-count">{notificationItems.length}</span>}
            {tab === 'Unread' && <span className="filter-count">{unreadCount}</span>}
          </button>
        ))}
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="notif-empty">
          <CheckCircle size={48} color="#10b981" />
          <h3>All caught up!</h3>
          <p>No notifications to show.</p>
        </div>
      ) : (
        <div className="notif-list">
          {filtered.map((item) => {
            if (item.kind === 'ticket') {
              const ticket = item.payload;
              const isResolved = item.resolved;

              return (
                <div
                  key={`ticket-${item.key}`}
                  className={`notif-item ${isResolved || item.read ? 'notif-item-resolved' : ''}`}
                  style={{ borderLeft: `4px solid ${isResolved || item.read ? '#94a3b8' : '#2563eb'}`, background: '#eff6ff' }}
                >
                  <div className="notif-item-icon" style={{ background: '#eff6ff', border: '1px solid #bfdbfe' }}>
                    <LifeBuoy size={18} color="#2563eb" />
                  </div>
                  <div className="notif-item-body">
                    <div className="notif-item-top">
                      <span className="notif-severity" style={{ color: '#2563eb' }}>SUPPORT</span>
                      <span className={`notif-status-badge ${isResolved ? 'badge-resolved' : 'badge-active'}`}>
                        {ticket.status || 'Open'}
                      </span>
                    </div>
                    <p className="notif-message">{ticket.subject || `Ticket ${ticket.id || item.key}`}</p>
                    <div className="notif-meta">
                      <span className="notif-device">🎫 {ticket.priority || 'Medium'} priority</span>
                      <span className="notif-time"><Clock size={12} /> {getTimeAgo(ticket.createdAt || ticket.updatedAt)}</span>
                    </div>
                  </div>
                  <button
                    className="notif-resolve-btn"
                    title="Open ticket"
                    onClick={async () => {
                      await markItemRead(item);
                      navigate(ticketRoute);
                    }}
                  >
                    <ArrowUpRight size={14} />
                  </button>
                </div>
              );
            }

            const alert = item.payload;
            const meta = severityMeta[alert.severity] || severityMeta.Info;
            const { Icon } = meta;
            const isResolved = item.resolved;

            return (
              <div
                key={`alert-${item.key}`}
                className={`notif-item ${isResolved || item.read ? 'notif-item-resolved' : ''}`}
                style={{ borderLeft: `4px solid ${meta.color}`, background: meta.bg }}
              >
                <div className="notif-item-icon" style={{ background: meta.bg, border: `1px solid ${meta.border}` }}>
                  <Icon size={18} color={meta.color} />
                </div>
                <div className="notif-item-body">
                  <div className="notif-item-top">
                    <span className="notif-severity" style={{ color: meta.color }}>
                      {alert.severity}
                    </span>
                    <span className={`notif-status-badge ${isResolved ? 'badge-resolved' : 'badge-active'}`}>
                      {alert.status || 'Active'}
                    </span>
                  </div>
                  <p className="notif-message">
                    {alert.message || alert.triggerReason || 'System notification'}
                  </p>
                  <div className="notif-meta">
                    <span className="notif-device">
                      📡 {alert.device || alert.deviceName || 'Unknown Device'}
                    </span>
                    <span className="notif-time">
                      <Clock size={12} /> {getTimeAgo(alert.createdAt)}
                    </span>
                  </div>
                </div>
                {!isResolved && (
                  <button
                    className="notif-resolve-btn"
                    title="Mark as Resolved"
                    onClick={() => markResolved(item.key)}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default Notifications;
