import { ref, push, serverTimestamp } from 'firebase/database';
import { database } from '../firebase';

/**
 * Logs user and system activities for security auditing.
 * @param {string} userId - The UID of the user performing the action
 * @param {string} userEmail - The email of the user
 * @param {string} action - The action taking place (e.g., 'LOGIN', 'CONFIGURE_DEVICE', 'MARK_FALSE_ALARM')
 * @param {Object} details - Additional structured data describing the action
 */
export const logActivity = async (userId, userEmail, action, details = {}) => {
  try {
    const auditRef = ref(database, 'auditLogs');
    await push(auditRef, {
      userId: userId || 'system',
      userEmail: userEmail || 'system@ipredict.local',
      action,
      details,
      timestamp: serverTimestamp(),
      userAgent: navigator.userAgent
    });
  } catch (error) {
    console.error('Failed to log activity:', error);
  }
};
