// Firebase Cloud Functions — iPredict Security Layer
// Handles OTP verification server-side so the code NEVER reaches the client
'use strict';

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps }  = require('firebase-admin/app');
const { getDatabase }             = require('firebase-admin/database');
const crypto                      = require('node:crypto');

if (!getApps().length) initializeApp();

// ─── Helper ──────────────────────────────────────────────────────────────────

/**
 * HMAC-SHA256 of the OTP code, keyed by uid + createdAt.
 * Identical algorithm to the one used in AuthContext.jsx (browser side),
 * but executed here in Node so the hash is computed ONCE, stored, and the
 * raw code is never written to the database at all.
 */
function computeCodeHash(code, uid, createdAt) {
  return crypto
    .createHmac('sha256', `${uid}:${createdAt}`)
    .update(String(code))
    .digest('hex');
}

// ─── FUNCTION: verifyLoginOtp ─────────────────────────────────────────────────
/**
 * Called by the frontend after the user types their 6-digit code.
 * - Reads otp_sessions/{uid} with Admin SDK (bypasses client rules)
 * - Validates expiry, attempt limit, and HMAC match
 * - Clears the session on success (no code/hash left in DB)
 * - Returns { success: true } — frontend then updates its own state
 *
 * The client NEVER sees the codeHash. The codeHash field is blocked from
 * client reads via Firebase Rules (see firebase.database.rules.json).
 */
exports.verifyLoginOtp = onCall(
  { region: 'us-central1', enforceAppCheck: false },
  async (request) => {
    // 1. Must be authenticated
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'You must be signed in.');
    }

    // 2. Validate input
    const otp = String(request.data?.otp || '').trim();
    if (!/^\d{6}$/.test(otp)) {
      throw new HttpsError('invalid-argument', 'OTP must be a 6-digit number.');
    }

    const db  = getDatabase();
    const sessionRef = db.ref(`otp_sessions/${uid}`);
    const snapshot   = await sessionRef.get();
    const session    = snapshot.val();

    // 3. Session must exist
    if (!session) {
      throw new HttpsError('not-found', 'No active OTP session. Request a new code.');
    }

    const nowSeconds = Math.floor(Date.now() / 1000);

    // 4. Check expiry
    if (Number(session.expiresAt || 0) <= nowSeconds) {
      await sessionRef.remove().catch(() => {});
      throw new HttpsError('deadline-exceeded', 'OTP code expired. Request a new code.');
    }

    // 5. Attempt limit (server-enforced — cannot be bypassed by clearing localStorage)
    const MAX_ATTEMPTS = 5;
    if (Number(session.attempts || 0) >= MAX_ATTEMPTS) {
      await sessionRef.remove().catch(() => {});
      throw new HttpsError('resource-exhausted', 'Too many incorrect attempts. Request a new code.');
    }

    // 6. Verify HMAC — server-side comparison, attacker never sees codeHash
    const expectedHash = computeCodeHash(otp, uid, session.createdAt);
    if (expectedHash !== session.codeHash) {
      await sessionRef.update({
        attempts: Number(session.attempts || 0) + 1,
        updatedAt: nowSeconds,
      }).catch(() => {});
      throw new HttpsError('invalid-argument', 'Invalid OTP code. Please try again.');
    }

    // 7. Success — wipe the session entirely (no hash left in DB)
    await sessionRef.remove().catch(() => {});

    // 8. Mark user as OTP-verified in a write-only field (client cannot fake this
    //    because Firebase Rules allow only the Cloud Function's admin write here)
    await db.ref(`users/${uid}/otpVerifiedAt`).set(nowSeconds).catch(() => {});

    return { success: true };
  },
);
