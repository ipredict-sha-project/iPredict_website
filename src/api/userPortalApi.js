import { get, query as databaseQuery, orderByChild, equalTo, ref } from 'firebase/database';
import { database } from '../firebase';

const normalizeTicketRows = (raw = {}) => {
  return Object.entries(raw || {}).map(([key, value]) => ({
    firebaseKey: key,
    id: String(value?.id || key),
    status: String(value?.status || 'Open'),
    assignedAgentName: String(value?.assignedAgentName || value?.assignedTo || ''),
  }));
};

export const fetchUserPortalSummary = async ({ uid }) => {
  if (!uid) {
    return {
      total: 0,
      open: 0,
      inProgress: 0,
      resolved: 0,
      connectedAdmins: 0,
      connectedAdminNames: [],
    };
  }

  const ticketsQuery = databaseQuery(
    ref(database, 'support_tickets'),
    orderByChild('requesterUid'),
    equalTo(uid),
  );

  const snapshot = await get(ticketsQuery);
  const rows = normalizeTicketRows(snapshot.val() || {});

  const open = rows.filter((ticket) => ticket.status.toLowerCase() === 'open').length;
  const inProgress = rows.filter((ticket) => ticket.status.toLowerCase() === 'in progress').length;
  const resolved = rows.filter((ticket) => ticket.status.toLowerCase() === 'resolved').length;

  const connectedAdminNames = Array.from(
    new Set(
      rows
        .map((ticket) => ticket.assignedAgentName)
        .filter((value) => Boolean(String(value || '').trim())),
    ),
  );

  return {
    total: rows.length,
    open,
    inProgress,
    resolved,
    connectedAdmins: connectedAdminNames.length,
    connectedAdminNames,
  };
};