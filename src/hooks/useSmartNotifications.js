import { useEffect } from 'react';
import { ref, onValue } from 'firebase/database';
import { database } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';

const toEpochMs = (value) => {
  const numeric = Number(value || 0);
  if (!numeric) return 0;
  return numeric > 1e12 ? numeric : numeric * 1000;
};

export function useSmartNotifications() {
  const { currentUser } = useAuth();
  const { settings } = useData();

  useEffect(() => {
    if (!currentUser) return;

    const systemSettings = settings?.system || settings || {};
    const notifications = systemSettings?.notifications || {};
    const browserNotificationsEnabled =
      notifications.systemAlerts !== false && notifications.inApp !== false;

    if (!browserNotificationsEnabled) return;

    // Check if browser supports notifications
    if (!("Notification" in globalThis)) {
      return;
    }

    // Request permission
    if (Notification.permission !== "granted" && Notification.permission !== "denied") {
      Notification.requestPermission();
    }

    const alertsRef = ref(database, 'alerts');
    const supportTicketsRef = ref(database, 'support_tickets');
    const isSupportManager = ['Admin', 'Super Admin'].includes(String(currentUser?.role || ''));
    let latestKnownAlertId = null;
    let latestKnownTicketId = null;

    const unsubscribe = onValue(alertsRef, (snapshot) => {
      const data = snapshot.val();
      if (!data || typeof data !== 'object') return;

      const newestEntry = Object.entries(data)
        .map(([key, value]) => ({ key, ...value }))
        .sort((a, b) => toEpochMs(b.createdAt || b.updatedAt) - toEpochMs(a.createdAt || a.updatedAt))[0];

      if (!newestEntry) return;

      const newestId = newestEntry.id || newestEntry.firebaseKey || newestEntry.key;

      if (!latestKnownAlertId) {
        latestKnownAlertId = newestId;
        return;
      }

      if (newestId === latestKnownAlertId) return;
      latestKnownAlertId = newestId;

      if (Notification.permission === "granted") {
        const normalizedStatus = String(newestEntry.status || '').toLowerCase();
        if (normalizedStatus === 'false_alarm' || normalizedStatus === 'resolved') {
          return;
        }

        const msg = newestEntry.message || newestEntry.triggerReason || "تنبيه جديد من النظام";
        const notification = new Notification("IPredict Alert (تنبيه)", {
          body: msg,
          icon: "/IPREDICT.jpeg"
        });

        notification.onclick = () => {
          globalThis.focus();
          globalThis.location.href = '/alerts';
        };
      }
    });

    const unsubscribeTickets = isSupportManager
      ? onValue(supportTicketsRef, (snapshot) => {
        const data = snapshot.val();
        if (!data || typeof data !== 'object') return;

        const newestEntry = Object.entries(data)
          .map(([key, value]) => ({ key, ...value }))
          .sort((a, b) => toEpochMs(b.createdAt || b.updatedAt) - toEpochMs(a.createdAt || a.updatedAt))[0];

        if (!newestEntry) return;

        const newestId = newestEntry.id || newestEntry.firebaseKey || newestEntry.key;

        if (!latestKnownTicketId) {
          latestKnownTicketId = newestId;
          return;
        }

        if (newestId === latestKnownTicketId) return;
        latestKnownTicketId = newestId;

        if (Notification.permission === 'granted') {
          const normalizedStatus = String(newestEntry.status || '').toLowerCase();
          if (normalizedStatus === 'resolved' || normalizedStatus === 'closed') return;

          const notification = new Notification('New Support Ticket', {
            body: newestEntry.subject || `Ticket ${newestId} was created`,
            icon: '/IPREDICT.jpeg',
          });

          notification.onclick = () => {
            globalThis.focus();
            globalThis.location.href = '/support';
          };
        }
      })
      : () => {};

    return () => {
      unsubscribe();
      unsubscribeTickets();
    };
  }, [currentUser, settings]);
}
