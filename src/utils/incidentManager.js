import { ref, update, serverTimestamp } from 'firebase/database';
import { database } from '../firebase';
import { logActivity } from './auditLogger';

/**
 * Updates an incident's status to indicate if it is a real issue or a false alarm.
 * This feedback loop is CRITICAL for training a predictive engine (AI).
 * 
 * @param {string} incidentId - The ID of the alert/incident in Realtime Database
 * @param {string} status - 'real', 'false_alarm', 'resolved'
 * @param {string} userId - The UID of the admin verifying the incident
 * @param {string} userEmail - The email of the admin
 * @param {string} notes - Optional notes left by the admin
 */
export const markIncidentStatus = async (incidentId, status, userId, userEmail, notes = '') => {
  try {
    const incidentRef = ref(database, `incidents/${incidentId}`);
    
    // Update the incident document
    await update(incidentRef, {
      verificationStatus: status, // e.g. "false_alarm", "real", "pending"
      updatedAt: serverTimestamp(),
      verifiedBy: userEmail,
      verificationNotes: notes
    });
    
    // Add it to the permanent audit trail
    await logActivity(userId, userEmail, 'VERIFY_INCIDENT', {
      incidentId,
      newStatus: status,
      notes
    });

    return true;
  } catch (error) {
    console.error('Failed to update incident status:', error);
    return false;
  }
};
