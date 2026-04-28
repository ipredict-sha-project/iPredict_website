/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  createUserWithEmailAndPassword,
  getMultiFactorResolver,
  multiFactor,
  onAuthStateChanged,
  PhoneAuthProvider,
  PhoneMultiFactorGenerator,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  TotpMultiFactorGenerator,
  verifyBeforeUpdateEmail,
  confirmPasswordReset,
} from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { get, onValue, ref, push, set, update, remove, serverTimestamp, onDisconnect } from 'firebase/database';
import { auth, database } from '../firebase';
import { hasLoginOtpEmailConfig, sendLoginOtpEmail } from '../utils/emailService';
import { generateOtpCode } from '../utils/otp';

// ─── Secure OTP helper (browser-side, used only for GENERATING the hash to store)
// The COMPARISON happens server-side in the Cloud Function — client never sees codeHash.
const computeOtpHash = async (code, uid, createdAt) => {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(`${uid}:${createdAt}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(String(code)));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
};

const AuthContext = createContext();
const BYPASS_AUTH = import.meta.env.VITE_BYPASS_AUTH === 'true';
const BYPASS_AUTH_ENABLED = BYPASS_AUTH && !import.meta.env.PROD;
const ENFORCE_ACCOUNT_STATUS = import.meta.env.VITE_ENFORCE_ACCOUNT_STATUS === 'true';
const REQUIRE_EMAIL_VERIFIED = import.meta.env.VITE_REQUIRE_EMAIL_VERIFIED === 'true';
const REQUIRE_LOGIN_OTP = import.meta.env.VITE_REQUIRE_LOGIN_OTP === 'true' || hasLoginOtpEmailConfig();
const ALLOW_NGROK_OTP_FALLBACK = import.meta.env.VITE_ALLOW_NGROK_OTP_FALLBACK !== 'false';
const PUBLIC_APP_URL = String(import.meta.env.VITE_PUBLIC_APP_URL || '').trim();
const LOGIN_OTP_TTL_MINUTES = Number(import.meta.env.VITE_LOGIN_OTP_TTL_MINUTES || 10);
const EMAIL_VERIFICATION_COOLDOWN_SECONDS = Number(import.meta.env.VITE_EMAIL_VERIFICATION_COOLDOWN_SECONDS || 60);
const PREMIUM_MFA_ENABLED = import.meta.env.VITE_ENABLE_PREMIUM_MFA === 'true';
const SESSION_TIMEOUT_MINUTES = Number(import.meta.env.VITE_SESSION_TIMEOUT_MINUTES || 30);
const USER_PRESENCE_HEARTBEAT_SECONDS = Number(import.meta.env.VITE_USER_PRESENCE_HEARTBEAT_SECONDS || 45);
const LOGIN_MAX_FAILED_ATTEMPTS = Number(import.meta.env.VITE_LOGIN_MAX_FAILED_ATTEMPTS || 5);
const LOGIN_ATTEMPT_WINDOW_MINUTES = Number(import.meta.env.VITE_LOGIN_ATTEMPT_WINDOW_MINUTES || 15);
const LOGIN_LOCKOUT_MINUTES = Number(import.meta.env.VITE_LOGIN_LOCKOUT_MINUTES || 15);
// SECURITY: Super admin emails must NOT be hardcoded in the client bundle.
// They are defined via VITE_SUPER_ADMIN_EMAILS in .env (still visible in bundle
// as VITE_* vars are compiled). For true protection rely on Firebase Rules only.
// Do NOT add email addresses here.

const toPositiveNumber = (value, fallback) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
};

const normalizeBaseUrl = (value = '') => String(value || '').trim().replace(/\/+$/, '');

const joinUrl = (baseUrl, path = '') => {
  const normalizedBase = normalizeBaseUrl(baseUrl);
  const normalizedPath = String(path || '').startsWith('/') ? path : `/${String(path || '')}`;
  return `${normalizedBase}${normalizedPath}`;
};

const isLocalhostLike = (hostname = '') => {
  const host = String(hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
};

export const useAuth = () => {
  return useContext(AuthContext);
};

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [otpSession, setOtpSession] = useState(null);
  const [otpVerified, setOtpVerified] = useState(true);
  const [otpSessionReady, setOtpSessionReady] = useState(false);
  const authBootstrappingRef = useRef(false);
  const lastKnownUidRef = useRef(null);
  const recaptchaVerifierRef = useRef(null);
  const recaptchaContainerIdRef = useRef('');
  const superAdminList = useMemo(
    () => {
      // SECURITY: VITE_* vars are embedded in the JS bundle and visible in DevTools.
      // This list is for UX only (fast role resolution). The real enforcement is
      // in Firebase Rules: root.child('users').child(auth.uid).child('role').val()
      return (import.meta.env.VITE_SUPER_ADMIN_EMAILS || '')
        .split(',')
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean);
    },
    [],
  );

  const isVerificationPendingProfile = (profile = {}) => {
    const status = String(profile?.status || '').toLowerCase();
    const reason = String(profile?.disabledReason || '').toLowerCase();

    if (status === 'pending verification') return true;
    if (profile?.verificationPending) return true;

    return status === 'disabled' && reason === 'email_verification_pending';
  };

  const activateVerifiedAccountIfNeeded = async (user, profile = {}) => {
    if (!user?.emailVerified || !isVerificationPendingProfile(profile)) {
      return profile;
    }

    const now = Math.floor(Date.now() / 1000);
    const nextProfile = {
      ...profile,
      status: 'Active',
      disabledReason: '',
      verificationPending: false,
      emailVerified: true,
      verifiedAt: now,
    };

    await update(ref(database, `users/${user.uid}`), {
      status: 'Active',
      disabledReason: '',
      verificationPending: false,
      emailVerified: true,
      verifiedAt: now,
      _syncOrigin: 'web',
      updatedBy: 'web',
      updatedAt: now,
    }).catch(() => {});

    return nextProfile;
  };

  const isDisabledByAdmin = (profile = {}) => {
    if (isVerificationPendingProfile(profile)) {
      return false;
    }

    return String(profile?.status || '').toLowerCase() === 'disabled';
  };

  const shouldRequireLoginOtp = (profile = {}, userUid = null) => {
    if (BYPASS_AUTH_ENABLED) {
      return false;
    }

    const isRequired = Boolean(REQUIRE_LOGIN_OTP || profile?.loginOtpEnabled || profile?.emailOtpEnabled);
    if (!isRequired) {
      return false;
    }

    if (userUid) {
      const trustedUntil = localStorage.getItem(`otp_trusted_${userUid}`);
      if (trustedUntil) {
        const expiresAt = Number(trustedUntil);
        if (Date.now() < expiresAt) {
          return false; // Device is trusted, bypass OTP
        }
      }
    }

    return true;
  };

  const isNgrokPreviewHost = () => {
    if (typeof globalThis.window === 'undefined') {
      return false;
    }

    const host = String(globalThis.location.hostname || '').toLowerCase();
    return host.endsWith('.ngrok-free.dev') || host.endsWith('.ngrok.io') || host.endsWith('.ngrok.app');
  };

  const isEmailOriginBlockedError = (error) => {
    const message = String(error?.message || '').toLowerCase();
    return (message.includes('origin') && message.includes('not allowed'))
      || (message.includes('domain') && message.includes('not allowed'))
      || (message.includes('blocked') && message.includes('domain'));
  };

  const shouldBypassOtpEmailFailure = (error) => {
    if (!ALLOW_NGROK_OTP_FALLBACK || !import.meta.env.DEV) {
      return false;
    }

    return isNgrokPreviewHost() && isEmailOriginBlockedError(error);
  };

  const resolveActionRedirectUrl = (path = '/reset-password') => {
    if (PUBLIC_APP_URL) {
      return joinUrl(PUBLIC_APP_URL, path);
    }

    if (typeof globalThis.window !== 'undefined' && globalThis.location?.origin) {
      // Never emit localhost/loopback links in emails because they fail on other devices.
      if (isLocalhostLike(globalThis.location.hostname)) {
        return '';
      }

      return joinUrl(globalThis.location.origin, path);
    }

    return '';
  };

  const isContinueUrlError = (error) => {
    const code = String(error?.code || '').toLowerCase();
    const message = String(error?.message || '').toLowerCase();

    if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
      return true;
    }

    return message.includes('continue') && (message.includes('invalid') || message.includes('unauthorized'));
  };

  const recordSuccessfulLogin = async (user, message) => {
    if (!user?.uid) {
      return;
    }

    const now = Math.floor(Date.now() / 1000);

    push(ref(database, 'activities'), {
      type: 'user',
      message,
      timestamp: Date.now(),
    }).catch(() => {});

    update(ref(database, `users/${user.uid}`), {
      lastLogin: new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      _syncOrigin: 'web',
      updatedBy: 'web',
      updatedAt: now,
    }).catch(() => {});
  };

  const loginThrottleConfig = useMemo(() => {
    const maxAttempts = Math.max(1, Math.floor(toPositiveNumber(LOGIN_MAX_FAILED_ATTEMPTS, 5)));
    const attemptWindowMs = toPositiveNumber(LOGIN_ATTEMPT_WINDOW_MINUTES, 15) * 60 * 1000;
    const lockoutMs = toPositiveNumber(LOGIN_LOCKOUT_MINUTES, 15) * 60 * 1000;
    const sessionTimeoutMs = toPositiveNumber(SESSION_TIMEOUT_MINUTES, 30) * 60 * 1000;

    return {
      maxAttempts,
      attemptWindowMs,
      lockoutMs,
      sessionTimeoutMs,
    };
  }, []);

  const getLoginThrottleKey = (email) => `ipredict_login_throttle_${String(email || '').trim().toLowerCase()}`;

  const readLoginThrottleState = (email) => {
    if (typeof globalThis.window === 'undefined' || !email) {
      return null;
    }

    try {
      const raw = globalThis.localStorage.getItem(getLoginThrottleKey(email));
      if (!raw) {
        return null;
      }

      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return null;
      }

      return {
        attempts: Number(parsed.attempts || 0),
        windowStartedAt: Number(parsed.windowStartedAt || 0),
        lockedUntil: Number(parsed.lockedUntil || 0),
      };
    } catch {
      return null;
    }
  };

  const writeLoginThrottleState = (email, state) => {
    if (typeof globalThis.window === 'undefined' || !email) {
      return;
    }

    try {
      globalThis.localStorage.setItem(getLoginThrottleKey(email), JSON.stringify(state));
    } catch {
      // Ignore local storage quota errors.
    }
  };

  const clearLoginThrottleState = (email) => {
    if (typeof globalThis.window === 'undefined' || !email) {
      return;
    }

    try {
      globalThis.localStorage.removeItem(getLoginThrottleKey(email));
    } catch {
      // Ignore local storage errors.
    }
  };

  const logFailedLoginAttempt = async ({
    email,
    reason,
    attemptCount,
    remainingAttempts,
    lockedUntil,
  }) => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const now = Math.floor(Date.now() / 1000);
    const isLocked = Boolean(lockedUntil && lockedUntil > Date.now());

    push(ref(database, 'activities'), {
      type: 'security',
      message: `Failed login attempt for ${normalizedEmail || 'unknown user'}.`,
      status: 'failed',
      timestamp: Date.now(),
      metadata: {
        email: normalizedEmail,
        reason,
        attemptCount,
        remainingAttempts,
        lockedUntil,
        isLocked,
      },
      _syncOrigin: 'web',
      updatedBy: 'web',
      createdAt: now,
    }).catch(() => {});

    const auditRef = push(ref(database, 'audit_logs'));
    set(auditRef, {
      id: auditRef.key,
      eventType: 'auth.login.failed',
      category: 'auth',
      severity: isLocked ? 'warning' : 'info',
      actorUid: '',
      actorEmail: normalizedEmail,
      actorName: normalizedEmail || 'anonymous',
      targetId: normalizedEmail,
      message: isLocked
        ? `Login lockout triggered for ${normalizedEmail || 'unknown user'}.`
        : `Failed login for ${normalizedEmail || 'unknown user'}.`,
      metadata: {
        reason,
        attemptCount,
        remainingAttempts,
        lockedUntil,
        isLocked,
      },
      createdAt: now,
      _syncOrigin: 'web',
      updatedBy: 'web',
    }).catch(() => {});
  };

  const getLoginLockoutState = (email) => {
    const now = Date.now();
    const current = readLoginThrottleState(email);
    if (!current) {
      return { blocked: false, retryAfterMs: 0 };
    }

    if (current.lockedUntil > now) {
      return {
        blocked: true,
        retryAfterMs: current.lockedUntil - now,
      };
    }

    if (current.windowStartedAt > 0 && now - current.windowStartedAt > loginThrottleConfig.attemptWindowMs) {
      clearLoginThrottleState(email);
    }

    return { blocked: false, retryAfterMs: 0 };
  };

  const registerFailedLogin = async (email, reason = 'auth/invalid-credential') => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail) {
      return;
    }

    const now = Date.now();
    const current = readLoginThrottleState(normalizedEmail);
    const withinWindow = current?.windowStartedAt && (now - current.windowStartedAt) <= loginThrottleConfig.attemptWindowMs;

    const nextAttempts = withinWindow ? Number(current?.attempts || 0) + 1 : 1;
    const windowStartedAt = withinWindow ? Number(current?.windowStartedAt || now) : now;
    const lockedUntil = nextAttempts >= loginThrottleConfig.maxAttempts
      ? now + loginThrottleConfig.lockoutMs
      : 0;

    writeLoginThrottleState(normalizedEmail, {
      attempts: nextAttempts,
      windowStartedAt,
      lockedUntil,
    });

    const remainingAttempts = Math.max(0, loginThrottleConfig.maxAttempts - nextAttempts);

    await logFailedLoginAttempt({
      email: normalizedEmail,
      reason,
      attemptCount: nextAttempts,
      remainingAttempts,
      lockedUntil,
    });
  };

  const clearMfaRecaptcha = () => {
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // Ignore recaptcha cleanup errors.
      }
    }

    recaptchaVerifierRef.current = null;
    recaptchaContainerIdRef.current = '';
  };

  const getMfaRecaptchaVerifier = (containerId, size = 'normal') => {
    if (typeof globalThis.window === 'undefined' || typeof document === 'undefined') {
      throw new TypeError('SMS verification is only available in a browser session.');
    }

    if (!containerId || !document.getElementById(containerId)) {
      throw new Error('SMS captcha container is missing on the page. Refresh and try again.');
    }

    if (recaptchaVerifierRef.current && recaptchaContainerIdRef.current !== containerId) {
      clearMfaRecaptcha();
    }

    if (!recaptchaVerifierRef.current) {
      recaptchaVerifierRef.current = new RecaptchaVerifier(auth, containerId, {
        size,
      });
      recaptchaContainerIdRef.current = containerId;
    }

    return recaptchaVerifierRef.current;
  };

  const mapPhoneMfaError = (error, fallbackMessage) => {
    const code = error?.code;

    if (code === 'auth/invalid-phone-number') {
      return 'Please enter a valid phone number in international format (for example +201234567890).';
    }
    if (code === 'auth/invalid-verification-code') {
      return 'Invalid SMS verification code. Please try again.';
    }
    if (code === 'auth/code-expired') {
      return 'This SMS code expired. Request a new code.';
    }
    if (code === 'auth/captcha-check-failed' || code === 'auth/missing-recaptcha-token') {
      return 'Captcha validation failed. Please retry and complete the captcha challenge.';
    }
    if (code === 'auth/quota-exceeded' || code === 'auth/too-many-requests') {
      return 'SMS quota exceeded. Try again later or use a Firebase test phone number for development.';
    }
    if (code === 'auth/billing-not-enabled') {
      return 'SMS verification requires billing. Upgrade this Firebase project to the Blaze plan, then retry.';
    }
    if (code === 'auth/requires-recent-login') {
      return 'Please log out and sign in again before updating your SMS second factor.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Phone-based MFA is not enabled for this Firebase project. Enable Phone provider and SMS MFA in Authentication settings.';
    }

    const firebaseMessage = String(error?.message || '').trim();
    const detailSuffix = code
      ? ` (${code}${firebaseMessage ? `: ${firebaseMessage}` : ''})`
      : firebaseMessage
        ? ` (${firebaseMessage})`
        : '';

    return `${fallbackMessage}${detailSuffix}`;
  };

  const buildTwoFactorStatus = (user = auth.currentUser) => {
    if (!user) {
      return {
        enabled: false,
        method: null,
        factor: null,
        totpFactor: null,
        phoneFactor: null,
        enrolledFactors: [],
      };
    }

    const enrolled = multiFactor(user).enrolledFactors || [];
    const totpFactor = enrolled.find((factor) => factor?.factorId === TotpMultiFactorGenerator.FACTOR_ID) || null;
    const phoneFactor = enrolled.find((factor) => factor?.factorId === PhoneMultiFactorGenerator.FACTOR_ID) || null;
    const enabled = enrolled.length > 0;
    const method = totpFactor && phoneFactor
      ? 'totp+sms'
      : totpFactor
        ? 'totp'
        : phoneFactor
          ? 'sms'
          : null;

    return {
      enabled,
      method,
      factor: totpFactor || phoneFactor,
      totpFactor,
      phoneFactor,
      enrolledFactors: enrolled,
    };
  };

  const syncTwoFactorProfileState = async (user = auth.currentUser) => {
    if (!user?.uid) {
      return buildTwoFactorStatus(null);
    }

    const status = buildTwoFactorStatus(user);
    const now = Math.floor(Date.now() / 1000);

    await update(ref(database, `users/${user.uid}`), {
      twoFactorEnabled: status.enabled,
      twoFactorMethod: status.method || '',
      twoFactorPhoneMasked: status.phoneFactor?.phoneNumber || '',
      twoFactorUpdatedAt: now,
      _syncOrigin: 'web',
      updatedBy: 'web',
      updatedAt: now,
    }).catch(() => {});

    setCurrentUser((prev) => {
      if (!prev) return prev;

      return {
        ...prev,
        twoFactorEnabled: status.enabled,
        twoFactorMethod: status.method || '',
        twoFactorPhoneMasked: status.phoneFactor?.phoneNumber || '',
      };
    });

    return status;
  };

  const issueEmailOtpChallenge = async (user, profile = {}) => {
    if (!user?.uid) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    const otpCode = generateOtpCode(6);
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = now + (LOGIN_OTP_TTL_MINUTES * 60);

    // SECURITY FIX: Store only the HMAC hash — never the raw code.
    // The hash is keyed by uid+createdAt so a rainbow table per-session
    // is infeasible without server access. Verification is done server-side
    // in the Cloud Function (functions/index.js) which reads the hash via
    // Admin SDK — the client Firebase Rule blocks reading 'codeHash'.
    const codeHash = await computeOtpHash(otpCode, user.uid, now);

    const session = {
      uid: user.uid,
      email: user.email || '',
      name: profile?.name || user.displayName || 'Admin User',
      // code: NOT STORED — raw OTP is never written to the database
      codeHash, // only the HMAC hash; blocked from client reads via Firebase Rule
      status: 'pending',
      verified: false,
      attempts: 0,
      createdAt: now,
      expiresAt,
      purpose: 'login',
      loginOtpEnabled: true,
      _syncOrigin: 'web',
      updatedBy: 'web',
      updatedAt: now,
    };

    await set(ref(database, `otp_sessions/${user.uid}`), session);

    // Share only non-secret fields with local React state
    const publicSession = { ...session };
    delete publicSession.codeHash;
    setOtpSession(publicSession);
    setOtpVerified(false);

    try {
      await sendLoginOtpEmail({
        to_name: session.name,
        to_email: session.email,
        verification_code: otpCode, // sent via email only — never stored as plaintext
        expires_in_minutes: LOGIN_OTP_TTL_MINUTES,
        app_name: 'iPredict Admin Dashboard',
        account_email: session.email,
      });
    } catch (error) {
      await remove(ref(database, `otp_sessions/${user.uid}`)).catch(() => {});
      setOtpSession(null);
      setOtpVerified(true);
      setOtpSessionReady(true);
      throw new Error(error?.message || 'Unable to send the OTP email right now.');
    }

    setOtpSessionReady(true);

    push(ref(database, 'activities'), {
      type: 'security',
      message: `Login OTP sent to ${user.email || user.uid}`,
      timestamp: Date.now(),
    }).catch(() => {});

    return publicSession;
  };

  const tryIssueEmailOtpChallenge = async (user, profile = {}) => {
    try {
      await issueEmailOtpChallenge(user, profile);
      return { otpRequired: true, otpBypassed: false };
    } catch (error) {
      if (!shouldBypassOtpEmailFailure(error)) {
        throw error;
      }

      const now = Math.floor(Date.now() / 1000);

      await remove(ref(database, `otp_sessions/${user.uid}`)).catch(() => {});
      setOtpSession(null);
      setOtpVerified(true);
      setOtpSessionReady(true);

      push(ref(database, 'activities'), {
        type: 'security',
        status: 'warning',
        message: `OTP email bypass enabled for ${user.email || user.uid} on ngrok preview host.`,
        timestamp: Date.now(),
        metadata: {
          reason: String(error?.message || ''),
          host: typeof globalThis.window !== 'undefined' ? globalThis.location.host : '',
        },
        _syncOrigin: 'web',
        updatedBy: 'web',
        createdAt: now,
      }).catch(() => {});

      return {
        otpRequired: false,
        otpBypassed: true,
        bypassReason: String(error?.message || 'OTP email blocked by domain restriction.'),
      };
    }
  };

  const loadOtpSession = async (user) => {
    if (!user?.uid) {
      setOtpSession(null);
      setOtpVerified(true);
      return () => {};
    }

    return onValue(ref(database, `otp_sessions/${user.uid}`), (snapshot) => {
      const session = snapshot.val() || null;
      setOtpSession(session);
      setOtpSessionReady(true);

      if (!session) {
        setOtpVerified(true);
        return;
      }

      const now = Math.floor(Date.now() / 1000);
      const expired = Number(session.expiresAt || 0) <= now;
      const active = session.status === 'pending' && !expired;
      setOtpVerified(!active);
    });
  };

  useEffect(() => {
    let unsubscribeProfile = () => {};
    let unsubscribeOtpSession = () => {};

    if (BYPASS_AUTH_ENABLED && !auth.currentUser && !authBootstrappingRef.current) {
      authBootstrappingRef.current = true;

      void signInAnonymously(auth).catch((error) => {
        console.error('Anonymous Firebase auth failed:', error);
        authBootstrappingRef.current = false;
        setLoading(false);
      });
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      unsubscribeProfile();
      unsubscribeOtpSession();
      const previousUid = lastKnownUidRef.current;

      if (!user) {
        if (previousUid) {
          set(ref(database, `users/${previousUid}/isOnline`), false).catch(() => {});
          set(ref(database, `users/${previousUid}/lastActive`), serverTimestamp()).catch(() => {});
        }
        lastKnownUidRef.current = null;
        clearMfaRecaptcha();
        setCurrentUser(null);
        setOtpSession(null);
        setOtpVerified(true);
        setOtpSessionReady(true);
        if (!authBootstrappingRef.current) {
          setLoading(false);
        }
        return;
      }

      authBootstrappingRef.current = false;
      setOtpSessionReady(false);
      lastKnownUidRef.current = user.uid;

      // Real-time presence: mark online now and schedule forced offline on disconnect.
      try {
        const isOnlineRef = ref(database, `users/${user.uid}/isOnline`);
        const lastActiveRef = ref(database, `users/${user.uid}/lastActive`);

        await onDisconnect(isOnlineRef).set(false);
        await onDisconnect(lastActiveRef).set(serverTimestamp());
        await set(isOnlineRef, true);
        await set(lastActiveRef, serverTimestamp());
      } catch (error) {
        console.warn('Presence setup failed:', error);
      }

      const email = (user.email || '').toLowerCase();
      const isOwnerSuperAdmin = superAdminList.includes(email);
      const resolveProfile = (profile = {}) => ({
        id: user.uid,
        uid: user.uid,
        email: user.email,
        pendingEmail: profile.pendingEmail || '',
        name: profile.name || user.displayName || (BYPASS_AUTH_ENABLED ? 'Demo Admin' : 'Admin User'),
        role: isOwnerSuperAdmin ? 'Super Admin' : (profile.role || (BYPASS_AUTH_ENABLED ? 'Super Admin' : 'Admin')),
        status: profile.status || 'Active',
        presenceStatus: profile.presenceStatus || profile.presence || '',
        presenceEmoji: profile.presenceEmoji || profile.emoji || '',
        disabledReason: profile.disabledReason || '',
        verificationPending: Boolean(profile.verificationPending),
        emailVerified: Boolean(user.emailVerified || profile.emailVerified),
        emailVerificationSent: Boolean(profile.emailVerificationSent),
        emailVerificationLastSentAt: Number(profile.emailVerificationLastSentAt || 0),
        photoUrl: profile.photoUrl || user.photoURL || '',
        twoFactorEnabled: Boolean(profile.twoFactorEnabled),
        twoFactorMethod: profile.twoFactorMethod || '',
        loginOtpEnabled: Boolean(profile.loginOtpEnabled),
        emailOtpEnabled: Boolean(profile.emailOtpEnabled),
        forcePasswordReset: Boolean(profile.forcePasswordReset),
        passwordResetRequired: Boolean(profile.passwordResetRequired || profile.forcePasswordReset),
        permissions: profile.permissions && typeof profile.permissions === 'object' ? profile.permissions : {},
      });

      try {
        const profileSnapshot = await get(ref(database, `users/${user.uid}`));
        const rawProfile = profileSnapshot.val() || {};
        const profile = await activateVerifiedAccountIfNeeded(user, rawProfile);

        if (ENFORCE_ACCOUNT_STATUS && !BYPASS_AUTH_ENABLED && !isOwnerSuperAdmin && isDisabledByAdmin(profile)) {
          await signOut(auth).catch(() => {});
          setCurrentUser(null);
          setOtpSession(null);
          setOtpVerified(true);
          setOtpSessionReady(true);
          setLoading(false);
          return;
        }

        setCurrentUser(resolveProfile(profile));

        if (isOwnerSuperAdmin && profile.role !== 'Super Admin') {
          update(ref(database, `users/${user.uid}`), {
            role: 'Super Admin',
            _syncOrigin: 'web',
            updatedBy: 'web',
            updatedAt: Math.floor(Date.now() / 1000),
          }).catch(() => {});
        }

        if (user.email && (profile.email !== user.email || profile.pendingEmail)) {
          update(ref(database, `users/${user.uid}`), {
            email: user.email,
            pendingEmail: '',
            emailChangeRequestedAt: null,
            _syncOrigin: 'web',
            updatedBy: 'web',
            updatedAt: Math.floor(Date.now() / 1000),
          }).catch(() => {});
        }
      } catch {
        setCurrentUser(resolveProfile());
      }

      unsubscribeProfile = onValue(ref(database, `users/${user.uid}`), (snapshot) => {
        const profile = snapshot.val() || {};

        if (ENFORCE_ACCOUNT_STATUS && !BYPASS_AUTH_ENABLED && !isOwnerSuperAdmin && isDisabledByAdmin(profile)) {
          void signOut(auth).catch(() => {});
          setCurrentUser(null);
          return;
        }

        if (user.emailVerified && isVerificationPendingProfile(profile)) {
          void activateVerifiedAccountIfNeeded(user, profile);
        }

        setCurrentUser((previous) => {
          const resolved = resolveProfile(profile);

          if (!previous) {
            return resolved;
          }

          return {
            ...previous,
            ...resolved,
          };
        });
      });

      unsubscribeOtpSession = await loadOtpSession(user);

      setLoading(false);
    });

    return () => {
      unsubscribeProfile();
      unsubscribeOtpSession();
      unsubscribe();
    };
  }, [superAdminList]);

  const registerUserAccount = async ({ name, email, password }) => {
    if (BYPASS_AUTH_ENABLED) {
      throw new Error('User account creation is disabled while bypass auth is enabled.');
    }

    const normalizedName = String(name || '').trim();
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const normalizedPassword = String(password || '');

    if (!normalizedName) {
      throw new Error('Please enter your full name.');
    }

    if (!normalizedEmail) {
      throw new Error('Please enter a valid email address.');
    }

    if (normalizedPassword.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }

    let createdUserUid = '';

    try {
      const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, normalizedPassword);
      const user = credential.user;
      const now = Math.floor(Date.now() / 1000);
      createdUserUid = user.uid;

      await set(ref(database, `users/${user.uid}`), {
        name: normalizedName,
        email: normalizedEmail,
        role: 'User',
        status: 'Pending Verification',
        verificationPending: true,
        disabledReason: 'email_verification_pending',
        emailVerified: false,
        emailVerificationSent: false,
        loginOtpEnabled: false,
        emailOtpEnabled: false,
        twoFactorEnabled: false,
        permissions: {},
        assignedDevicesCount: 0,
        createdAt: now,
        updatedAt: now,
        _syncOrigin: 'web',
        updatedBy: 'web',
      });

      let verificationSent = false;
      try {
        const redirectUrl = resolveActionRedirectUrl('/reset-password');
        if (redirectUrl) {
          try {
            await sendEmailVerification(user, {
              url: redirectUrl,
              handleCodeInApp: false,
            });
          } catch (error) {
            if (!isContinueUrlError(error)) {
              throw error;
            }
            await sendEmailVerification(user);
          }
        } else {
          await sendEmailVerification(user);
        }
        verificationSent = true;
      } catch {
        verificationSent = false;
      }

      await update(ref(database, `users/${user.uid}`), {
        emailVerificationSent: verificationSent,
        _syncOrigin: 'web',
        updatedBy: 'web',
        updatedAt: Math.floor(Date.now() / 1000),
      }).catch(() => {});

      await signOut(auth).catch(() => {});

      return {
        uid: user.uid,
        email: normalizedEmail,
        verificationSent,
      };
    } catch (error) {
      if (createdUserUid && auth.currentUser?.uid === createdUserUid) {
        await signOut(auth).catch(() => {});
      }

      const code = error?.code;

      if (code === 'auth/email-already-in-use') {
        throw new Error('This email is already registered. Please sign in instead.');
      }
      if (code === 'auth/invalid-email') {
        throw new Error('Please enter a valid email address.');
      }
      if (code === 'auth/weak-password') {
        throw new Error('Password is too weak. Use at least 6 characters.');
      }
      if (code === 'auth/operation-not-allowed') {
        throw new Error('Email/password sign-up is disabled in Firebase Authentication settings.');
      }
      if (String(error?.message || '').toLowerCase().includes('permission_denied')) {
        throw new Error('Unable to save your account profile in Firebase. Check database rules for self sign-up.');
      }

      throw new Error('Unable to create account right now. Please try again.');
    }
  };

  const login = async (email, password) => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const lockState = getLoginLockoutState(normalizedEmail);

    if (lockState.blocked) {
      const minutes = Math.max(1, Math.ceil(lockState.retryAfterMs / 60000));
      throw new Error(`Too many failed attempts. Try again in ${minutes} minute(s).`);
    }

    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      const user = credential.user;
      const now = Math.floor(Date.now() / 1000);

      clearLoginThrottleState(normalizedEmail);

      const profileSnapshot = await get(ref(database, `users/${user.uid}`)).catch(() => null);
      const profile = profileSnapshot?.val?.() || {};

      if (!user.emailVerified) {
        const lastSentAt = Number(profile?.emailVerificationLastSentAt || 0);
        const cooldownSeconds = Math.max(15, Number.isFinite(EMAIL_VERIFICATION_COOLDOWN_SECONDS)
          ? EMAIL_VERIFICATION_COOLDOWN_SECONDS
          : 60);
        const canSendNewVerification = !lastSentAt || (now - lastSentAt) >= cooldownSeconds;

        if (canSendNewVerification) {
          let verificationSent = false;

          try {
            const redirectUrl = resolveActionRedirectUrl('/reset-password');
            if (redirectUrl) {
              try {
                await sendEmailVerification(user, {
                  url: redirectUrl,
                  handleCodeInApp: false,
                });
              } catch (error) {
                if (!isContinueUrlError(error)) {
                  throw error;
                }
                await sendEmailVerification(user);
              }
            } else {
              await sendEmailVerification(user);
            }

            verificationSent = true;
          } catch {
            verificationSent = false;
          }

          if (verificationSent) {
            await update(ref(database, `users/${user.uid}`), {
              emailVerificationSent: true,
              emailVerified: false,
              emailVerificationLastSentAt: now,
              _syncOrigin: 'web',
              updatedBy: 'web',
              updatedAt: now,
            }).catch(() => {});
          }
        }
      }

      if (!user.emailVerified && REQUIRE_EMAIL_VERIFIED) {
        await signOut(auth).catch(() => {});
        throw new Error('Please verify your email first. Check your inbox (or spam), then try signing in again.');
      }

      if (isVerificationPendingProfile(profile)) {
        await activateVerifiedAccountIfNeeded(user, profile);
      } else if (ENFORCE_ACCOUNT_STATUS && isDisabledByAdmin(profile)) {
        await signOut(auth).catch(() => {});
        throw new Error('Your account is disabled. Please contact a Super Admin.');
      }

      if (shouldRequireLoginOtp(profile, user.uid)) {
        const otpResult = await tryIssueEmailOtpChallenge(user, profile);
        if (otpResult.otpRequired) {
          return { user, otpRequired: true };
        }
      }

      await recordSuccessfulLogin(user, `User logged in: ${email}`);

      return { user, otpRequired: false };
    } catch (error) {
      const code = error?.code;

      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        await registerFailedLogin(normalizedEmail, code);
      }

      if (code === 'auth/multi-factor-auth-required') {
        const resolver = getMultiFactorResolver(auth, error);
        const challengeError = new Error('Two-factor authentication code is required.');
        challengeError.code = code;
        challengeError.resolver = resolver;
        challengeError.hints = resolver?.hints || [];
        throw challengeError;
      }

      if (code === 'auth/invalid-credential') {
        throw new Error('Invalid email or password.');
      }
      if (code === 'auth/invalid-email') {
        throw new Error('Please enter a valid email address.');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error('Too many failed attempts. Please try again later.');
      }
      if (code === 'auth/network-request-failed') {
        throw new Error('Network error. Check your internet connection and try again.');
      }

      const customMessage = String(error?.message || '').trim();
      if (customMessage && !customMessage.toLowerCase().startsWith('firebase:')) {
        throw new Error(customMessage);
      }

      throw new Error('Unable to sign in right now. Please try again.');
    }
  };

  const completeTotpSignIn = async ({ resolver, enrollmentId, oneTimePassword }) => {
    if (!resolver) {
      throw new Error('Missing two-factor resolver. Please sign in again.');
    }

    const otp = String(oneTimePassword || '').trim();
    if (!otp) {
      throw new Error('Please enter the 2FA verification code.');
    }

    const targetEnrollmentId = enrollmentId
      || resolver.hints?.find((hint) => hint?.factorId === TotpMultiFactorGenerator.FACTOR_ID)?.uid
      || resolver.hints?.[0]?.uid;

    if (!targetEnrollmentId) {
      throw new Error('No enrolled 2FA method is available for this account.');
    }

    try {
      const assertion = TotpMultiFactorGenerator.assertionForSignIn(targetEnrollmentId, otp);
      const credential = await resolver.resolveSignIn(assertion);

      const profileSnapshot = await get(ref(database, `users/${credential.user.uid}`)).catch(() => null);
      const profile = profileSnapshot?.val?.() || {};

      if (shouldRequireLoginOtp(profile, credential.user.uid)) {
        const otpResult = await tryIssueEmailOtpChallenge(credential.user, profile);
        if (otpResult.otpRequired) {
          return { user: credential.user, otpRequired: true };
        }
      }

      await recordSuccessfulLogin(credential.user, `User logged in: ${credential.user.email || credential.user.uid}`);

      return { user: credential.user, otpRequired: false };
    } catch (error) {
      const code = error?.code;

      if (code === 'auth/invalid-verification-code') {
        throw new Error('Invalid 2FA code. Please try again.');
      }

      throw new Error('Unable to complete 2FA sign-in right now.');
    }
  };

  const startPhoneSecondFactorSignInChallenge = async ({
    resolver,
    enrollmentId,
    recaptchaContainerId = 'signin-mfa-recaptcha',
  }) => {
    if (!resolver) {
      throw new Error('Missing two-factor resolver. Please sign in again.');
    }

    const phoneHint = enrollmentId
      ? resolver.hints?.find((hint) => hint?.uid === enrollmentId && hint?.factorId === PhoneMultiFactorGenerator.FACTOR_ID)
      : resolver.hints?.find((hint) => hint?.factorId === PhoneMultiFactorGenerator.FACTOR_ID);

    if (!phoneHint) {
      throw new Error('No enrolled SMS second factor was found for this account.');
    }

    try {
      const verifier = getMfaRecaptchaVerifier(recaptchaContainerId, 'normal');
      const phoneAuthProvider = new PhoneAuthProvider(auth);

      const verificationId = await phoneAuthProvider.verifyPhoneNumber(
        {
          multiFactorHint: phoneHint,
          session: resolver.session,
        },
        verifier,
      );

      return {
        verificationId,
        enrollmentId: phoneHint.uid,
        phoneNumber: phoneHint.phoneNumber || '',
      };
    } catch (error) {
      throw new Error(mapPhoneMfaError(error, 'Unable to send SMS code for sign-in right now.'));
    }
  };

  const completePhoneSecondFactorSignIn = async ({ resolver, verificationId, verificationCode }) => {
    if (!resolver) {
      throw new Error('Missing two-factor resolver. Please sign in again.');
    }

    const normalizedVerificationId = String(verificationId || '').trim();
    if (!normalizedVerificationId) {
      throw new Error('Missing SMS verification session. Please request a new code.');
    }

    const smsCode = String(verificationCode || '').trim();
    if (!smsCode) {
      throw new Error('Please enter the SMS verification code.');
    }

    try {
      const credential = PhoneAuthProvider.credential(normalizedVerificationId, smsCode);
      const assertion = PhoneMultiFactorGenerator.assertion(credential);
      const signInResult = await resolver.resolveSignIn(assertion);

      const profileSnapshot = await get(ref(database, `users/${signInResult.user.uid}`)).catch(() => null);
      const profile = profileSnapshot?.val?.() || {};

      if (shouldRequireLoginOtp(profile, signInResult.user.uid)) {
        const otpResult = await tryIssueEmailOtpChallenge(signInResult.user, profile);
        if (otpResult.otpRequired) {
          return { user: signInResult.user, otpRequired: true };
        }
      }

      await recordSuccessfulLogin(signInResult.user, `User logged in: ${signInResult.user.email || signInResult.user.uid}`);
      clearMfaRecaptcha();

      return { user: signInResult.user, otpRequired: false };
    } catch (error) {
      throw new Error(mapPhoneMfaError(error, 'Unable to complete SMS second-factor sign-in right now.'));
    }
  };

  const logout = async () => {
    const userId = auth.currentUser?.uid;
    if (userId) {
      await remove(ref(database, `otp_sessions/${userId}`)).catch(() => {});
    }

    setOtpSession(null);
    setOtpVerified(true);
    setOtpSessionReady(true);
    clearMfaRecaptcha();

    // Explicit offline update for graceful logout.
    if (auth.currentUser) {
      const uid = auth.currentUser.uid;
      await set(ref(database, `users/${uid}/isOnline`), false);
      await set(ref(database, `users/${uid}/lastActive`), serverTimestamp());
    }
    await signOut(auth);
  };

  useEffect(() => {
    if (BYPASS_AUTH_ENABLED) {
      return undefined;
    }

    if (!currentUser?.uid || !currentUser?.email) {
      return undefined;
    }

    const timeoutMs = loginThrottleConfig.sessionTimeoutMs;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      return undefined;
    }

    let lastActivityAt = Date.now();
    let timedOut = false;

    const activityEvents = ['click', 'keydown', 'mousemove', 'scroll', 'touchstart'];
    const markActivity = () => {
      lastActivityAt = Date.now();
    };

    activityEvents.forEach((eventName) => {
      globalThis.addEventListener(eventName, markActivity, { passive: true });
    });

    const intervalId = globalThis.setInterval(() => {
      if (timedOut) {
        return;
      }

      const idleForMs = Date.now() - lastActivityAt;
      if (idleForMs < timeoutMs) {
        return;
      }

      timedOut = true;

      const now = Math.floor(Date.now() / 1000);
      const timeoutMinutes = Math.max(1, Math.round(timeoutMs / 60000));

      push(ref(database, 'activities'), {
        type: 'security',
        message: `Session expired for ${currentUser.email} due to inactivity (${timeoutMinutes} minutes).`,
        status: 'warning',
        timestamp: Date.now(),
        metadata: {
          uid: currentUser.uid,
          reason: 'inactivity_timeout',
          timeoutMinutes,
        },
        _syncOrigin: 'web',
        updatedBy: 'web',
        createdAt: now,
      }).catch(() => {});

      const auditRef = push(ref(database, 'audit_logs'));
      set(auditRef, {
        id: auditRef.key,
        eventType: 'auth.session.timeout',
        category: 'auth',
        severity: 'warning',
        actorUid: currentUser.uid,
        actorEmail: currentUser.email,
        actorName: currentUser.name || currentUser.email,
        targetId: currentUser.uid,
        message: `Session auto-logout due to inactivity (${timeoutMinutes} minutes).`,
        metadata: {
          timeoutMinutes,
          reason: 'inactivity_timeout',
        },
        createdAt: now,
        _syncOrigin: 'web',
        updatedBy: 'web',
      }).catch(() => {});

      set(ref(database, `users/${currentUser.uid}/isOnline`), false).catch(() => {});
      set(ref(database, `users/${currentUser.uid}/lastActive`), serverTimestamp()).catch(() => {});

      clearMfaRecaptcha();
      setOtpSession(null);
      setOtpVerified(true);
      setOtpSessionReady(true);

      signOut(auth).catch(() => {});
    }, 30000);

    return () => {
      globalThis.clearInterval(intervalId);
      activityEvents.forEach((eventName) => {
        globalThis.removeEventListener(eventName, markActivity);
      });
    };
  }, [currentUser?.uid, currentUser?.email, currentUser?.name, loginThrottleConfig.sessionTimeoutMs]);

  useEffect(() => {
    if (BYPASS_AUTH_ENABLED || !currentUser?.uid) {
      return undefined;
    }

    if (typeof globalThis.window === 'undefined') {
      return undefined;
    }

    const uid = currentUser.uid;
    const isOnlineRef = ref(database, `users/${uid}/isOnline`);
    const lastActiveRef = ref(database, `users/${uid}/lastActive`);
    const connectedRef = ref(database, '.info/connected');

    const heartbeatMs = Math.max(15, Math.floor(toPositiveNumber(USER_PRESENCE_HEARTBEAT_SECONDS, 45))) * 1000;

    const refreshPresence = () => {
      set(isOnlineRef, true).catch(() => {});
      set(lastActiveRef, serverTimestamp()).catch(() => {});
    };

    const unsubscribeConnected = onValue(connectedRef, (snapshot) => {
      if (snapshot.val() !== true) {
        return;
      }

      onDisconnect(isOnlineRef).set(false).catch(() => {});
      onDisconnect(lastActiveRef).set(serverTimestamp()).catch(() => {});
      refreshPresence();
    });

    const heartbeatIntervalId = globalThis.setInterval(() => {
      refreshPresence();
    }, heartbeatMs);

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      refreshPresence();
    };

    globalThis.addEventListener('focus', handleVisibility);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      unsubscribeConnected();
      globalThis.clearInterval(heartbeatIntervalId);
      globalThis.removeEventListener('focus', handleVisibility);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, [currentUser?.uid]);

  const verifyEmailOtp = async (oneTimePassword) => {
    const user = auth.currentUser;
    if (!user?.uid) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    const otp = String(oneTimePassword || '').trim();
    if (!otp) {
      throw new Error('Please enter the verification code.');
    }

    // SECURITY FIX: Verification is done server-side via Cloud Function.
    // The codeHash never leaves the server — this call returns only success/error.
    // Attack surface: attacker cannot read codeHash (Firebase Rule blocks it),
    // cannot brute-force (server enforces 5-attempt limit + expiry),
    // cannot replay (session is deleted on success).
    try {
      const functions = getFunctions();
      const verifyOtpFn = httpsCallable(functions, 'verifyLoginOtp');
      await verifyOtpFn({ otp });
    } catch (error) {
      // Map Cloud Function HttpsError codes to user-friendly messages
      const code = error?.code || '';
      if (code.includes('deadline-exceeded')) {
        throw new Error('OTP code expired. Please request a new code.');
      }
      if (code.includes('resource-exhausted')) {
        throw new Error('Too many incorrect attempts. Please request a new code.');
      }
      if (code.includes('not-found')) {
        throw new Error('No active OTP session. Please request a new code.');
      }
      throw new Error('Invalid OTP code. Please try again.');
    }

    // SECURITY FIX: Trusted device window reduced from 30 days → 8 hours.
    // sessionStorage would be ideal but breaks on tab close during OTP flow.
    // 8h is the maximum acceptable window for an admin dashboard.
    const TRUSTED_DEVICE_MS = 8 * 60 * 60 * 1000; // 8 hours
    localStorage.setItem(`otp_trusted_${user.uid}`, String(Date.now() + TRUSTED_DEVICE_MS));

    setOtpSession(null);
    setOtpVerified(true);
    setOtpSessionReady(true);

    await recordSuccessfulLogin(user, `User logged in: ${user.email || user.uid}`);
    return true;
  };

  const resendEmailOtp = async () => {
    const user = auth.currentUser;
    if (!user?.uid) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    const profileSnapshot = await get(ref(database, `users/${user.uid}`)).catch(() => null);
    const profile = profileSnapshot?.val?.() || {};

    return issueEmailOtpChallenge(user, profile);
  };

  const sendCurrentEmailVerificationLink = async () => {
    if (BYPASS_AUTH_ENABLED) {
      throw new Error('Email verification is disabled while bypass auth is enabled.');
    }

    const user = auth.currentUser;
    if (!user?.uid || !user?.email) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    if (user.emailVerified) {
      return { sent: false, alreadyVerified: true };
    }

    try {
      const now = Math.floor(Date.now() / 1000);
      const profileSnapshot = await get(ref(database, `users/${user.uid}`)).catch(() => null);
      const profile = profileSnapshot?.val?.() || {};
      const lastSentAt = Number(profile?.emailVerificationLastSentAt || currentUser?.emailVerificationLastSentAt || 0);

      const cooldownSeconds = Math.max(15, Number.isFinite(EMAIL_VERIFICATION_COOLDOWN_SECONDS)
        ? EMAIL_VERIFICATION_COOLDOWN_SECONDS
        : 60);

      if (lastSentAt > 0 && (now - lastSentAt) < cooldownSeconds) {
        const remaining = Math.max(1, cooldownSeconds - (now - lastSentAt));
        throw new Error(`Verification link was just sent. Please wait ${remaining} second(s) before trying again.`);
      }

      let fallbackUsed = false;
      const redirectUrl = resolveActionRedirectUrl('/settings');

      if (redirectUrl) {
        try {
          await sendEmailVerification(user, {
            url: redirectUrl,
            handleCodeInApp: false,
          });
        } catch (error) {
          if (!isContinueUrlError(error)) {
            throw error;
          }
          await sendEmailVerification(user);
          fallbackUsed = true;
        }
      } else {
        await sendEmailVerification(user);
        fallbackUsed = true;
      }

      await update(ref(database, `users/${user.uid}`), {
        emailVerificationSent: true,
        emailVerified: false,
        emailVerificationLastSentAt: now,
        _syncOrigin: 'web',
        updatedBy: 'web',
        updatedAt: now,
      }).catch(() => {});

      setCurrentUser((previous) => {
        if (!previous) return previous;
        return {
          ...previous,
          emailVerificationSent: true,
          emailVerified: false,
          emailVerificationLastSentAt: now,
        };
      });

      push(ref(database, 'activities'), {
        type: 'security',
        message: `Email verification link sent to ${user.email}${fallbackUsed ? ' (Firebase default link)' : ''}`,
        timestamp: Date.now(),
        _syncOrigin: 'web',
        updatedBy: 'web',
        createdAt: now,
      }).catch(() => {});

      return { sent: true, alreadyVerified: false, fallbackUsed };
    } catch (error) {
      const code = error?.code;

      if (code === 'auth/too-many-requests') {
        throw new Error('Too many requests from Firebase. Wait 1-2 minutes, then press Refresh Status before sending again.');
      }
      if (code === 'auth/requires-recent-login') {
        throw new Error('Please sign out and sign in again before sending a verification link.');
      }

      throw new Error('Unable to send verification link right now. Please try again.');
    }
  };

  const refreshCurrentUserEmailVerification = async () => {
    if (BYPASS_AUTH_ENABLED) {
      throw new Error('Email verification refresh is disabled while bypass auth is enabled.');
    }

    const user = auth.currentUser;
    if (!user?.uid) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    try {
      await user.reload();
      const refreshedUser = auth.currentUser || user;
      const now = Math.floor(Date.now() / 1000);

      if (!refreshedUser.emailVerified) {
        await update(ref(database, `users/${refreshedUser.uid}`), {
          emailVerified: false,
          _syncOrigin: 'web',
          updatedBy: 'web',
          updatedAt: now,
        }).catch(() => {});

        setCurrentUser((previous) => {
          if (!previous) return previous;
          return {
            ...previous,
            emailVerified: false,
          };
        });

        return { emailVerified: false, activated: false };
      }

      const profileSnapshot = await get(ref(database, `users/${refreshedUser.uid}`)).catch(() => null);
      const profile = profileSnapshot?.val?.() || {};
      const pendingProfile = isVerificationPendingProfile(profile);

      const updates = {
        emailVerified: true,
        emailVerificationSent: true,
        _syncOrigin: 'web',
        updatedBy: 'web',
        updatedAt: now,
      };

      if (pendingProfile) {
        updates.status = 'Active';
        updates.disabledReason = '';
        updates.verificationPending = false;
        updates.verifiedAt = now;
      }

      await update(ref(database, `users/${refreshedUser.uid}`), updates).catch(() => {});

      setCurrentUser((previous) => {
        if (!previous) return previous;
        return {
          ...previous,
          emailVerified: true,
          emailVerificationSent: true,
          verificationPending: pendingProfile ? false : previous.verificationPending,
          status: pendingProfile ? 'Active' : previous.status,
          disabledReason: pendingProfile ? '' : previous.disabledReason,
        };
      });

      push(ref(database, 'activities'), {
        type: 'security',
        message: `Email verified for ${refreshedUser.email || refreshedUser.uid}`,
        timestamp: Date.now(),
        _syncOrigin: 'web',
        updatedBy: 'web',
        createdAt: now,
      }).catch(() => {});

      return { emailVerified: true, activated: pendingProfile };
    } catch {
      throw new Error('Unable to refresh email verification status right now. Please try again.');
    }
  };

  const requestEmailChange = async (nextEmail) => {
    if (BYPASS_AUTH_ENABLED) {
      throw new Error('Email change is disabled while bypass auth is enabled.');
    }

    const user = auth.currentUser;
    if (!user) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    const candidate = String(nextEmail || '').trim().toLowerCase();
    if (!candidate) {
      throw new Error('Please enter a valid email address.');
    }

    if ((user.email || '').toLowerCase() === candidate) {
      throw new Error('The new email is the same as your current email.');
    }

    try {
      await verifyBeforeUpdateEmail(user, candidate);

      await update(ref(database, `users/${user.uid}`), {
        pendingEmail: candidate,
        emailChangeRequestedAt: Math.floor(Date.now() / 1000),
        _syncOrigin: 'web',
        updatedBy: 'web',
        updatedAt: Math.floor(Date.now() / 1000),
      }).catch(() => {});

      push(ref(database, 'activities'), {
        type: 'user',
        message: `User requested email change from ${user.email} to ${candidate}`,
        timestamp: Date.now(),
      }).catch(() => {});
    } catch (error) {
      const code = error?.code;

      if (code === 'auth/requires-recent-login') {
        throw new Error('Please log out and sign in again before changing email.');
      }
      if (code === 'auth/invalid-email') {
        throw new Error('Please enter a valid email address.');
      }
      if (code === 'auth/email-already-in-use') {
        throw new Error('This email is already used by another account.');
      }

      throw new Error('Unable to request email change right now. Please try again.');
    }
  };

  const sendResetPasswordLink = async (customEmail = '') => {
    const normalizedCustomEmail = String(customEmail || '').trim();

    // Allow admin-triggered reset for a target email even when bypass mode is enabled.
    if (BYPASS_AUTH_ENABLED && !normalizedCustomEmail) {
      throw new Error('Password reset is disabled while bypass auth is enabled.');
    }

    const email = normalizedCustomEmail || auth.currentUser?.email;
    if (!email) {
      throw new Error('Please provide an email address.');
    }

    try {
      const redirectUrl = resolveActionRedirectUrl('/reset-password');
      if (redirectUrl) {
        try {
          const actionCodeSettings = {
            url: redirectUrl,
            handleCodeInApp: false,
          };
          await sendPasswordResetEmail(auth, email, actionCodeSettings);
        } catch (error) {
          if (!isContinueUrlError(error)) {
            throw error;
          }
          await sendPasswordResetEmail(auth, email);
        }
      } else {
        await sendPasswordResetEmail(auth, email);
      }
    } catch (error) {
      const code = error?.code;

      // Do not throw 'user-not-found' to prevent email enumeration, unless you explicitly want to.
      if (code === 'auth/invalid-email') {
        throw new Error('Invalid email address format.');
      }
      
      throw new Error('Unable to send password reset link right now.');
    }
  };

  const confirmUserPasswordReset = async (oobCode, newPassword) => {
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
    } catch (error) {
      const code = error?.code;
      if (code === 'auth/invalid-action-code') {
        throw new Error('The reset link is invalid or has expired. Please request a new one.');
      }
      throw new Error('Unable to reset password right now.');
    }
  };

  const updateCurrentUserPassword = async (newPassword) => {
    if (BYPASS_AUTH_ENABLED) {
      throw new Error('Password update is disabled while bypass auth is enabled.');
    }

    const user = auth.currentUser;
    if (!user?.uid) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    const candidate = String(newPassword || '');
    if (candidate.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }

    try {
      await updatePassword(user, candidate);

      const now = Math.floor(Date.now() / 1000);
      await update(ref(database, `users/${user.uid}`), {
        forcePasswordReset: false,
        passwordResetRequired: false,
        lastPasswordChangeAt: now,
        _syncOrigin: 'web',
        updatedBy: 'web',
        updatedAt: now,
      }).catch(() => {});

      setCurrentUser((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          forcePasswordReset: false,
          passwordResetRequired: false,
        };
      });

      push(ref(database, 'activities'), {
        type: 'security',
        message: `Password updated by ${user.email || user.uid}`,
        timestamp: Date.now(),
      }).catch(() => {});

      return true;
    } catch (error) {
      const code = error?.code;

      if (code === 'auth/weak-password') {
        throw new Error('Password is too weak. Use a stronger password.');
      }
      if (code === 'auth/requires-recent-login') {
        throw new Error('For security, please sign in again before changing password.');
      }

      throw new Error('Unable to update password right now. Please try again.');
    }
  };

  const getTwoFactorStatus = () => {
    return buildTwoFactorStatus(auth.currentUser);
  };

  const startTotpEnrollment = async () => {
    if (BYPASS_AUTH_ENABLED) {
      throw new Error('2FA setup is disabled while bypass auth is enabled.');
    }

    if (!PREMIUM_MFA_ENABLED) {
      throw new Error('Premium MFA providers are disabled in this deployment. Continue with Email OTP in free mode.');
    }

    const user = auth.currentUser;
    if (!user) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    try {
      const session = await multiFactor(user).getSession();
      const secret = await TotpMultiFactorGenerator.generateSecret(session);
      const qrCodeUrl = secret.generateQrCodeUrl(user.email || user.uid, 'iPredict');

      return {
        secret,
        secretKey: secret.secretKey,
        qrCodeUrl,
        codeLength: secret.codeLength,
        codeIntervalSeconds: secret.codeIntervalSeconds,
        deadline: secret.enrollmentCompletionDeadline,
      };
    } catch (error) {
      console.error('2FA error:', error);
      const code = error?.code;

      if (code === 'auth/requires-recent-login') {
        throw new Error('Please log out and sign in again before enabling 2FA.');
      }
      
      if (
        code === 'auth/admin-restricted-operation'
        || code === 'auth/operation-not-supported-in-this-environment'
        || code === 'auth/unauthorized-domain'
        || code === 'auth/operation-not-allowed'
      ) {
        throw new Error('TOTP MFA is not enabled for this Firebase project. Enable Identity Platform and turn on TOTP under Authentication -> Sign-in method -> Multi-factor.');
      }

      throw new Error(error.message || 'Unable to start 2FA enrollment right now.');
    }
  };

  const confirmTotpEnrollment = async ({ secret, oneTimePassword, displayName = 'Authenticator App' }) => {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    if (!secret) {
      throw new Error('Missing enrollment secret. Start 2FA setup again.');
    }

    const otp = String(oneTimePassword || '').trim();
    if (!otp) {
      throw new Error('Please enter the authenticator code.');
    }

    try {
      const assertion = TotpMultiFactorGenerator.assertionForEnrollment(secret, otp);
      await multiFactor(user).enroll(assertion, displayName);

      await syncTwoFactorProfileState(user);

      push(ref(database, 'activities'), {
        type: 'security',
        message: `2FA enabled for ${user.email || user.uid}`,
        timestamp: Date.now(),
      }).catch(() => {});
      return true;
    } catch (error) {
      const code = error?.code;

      if (code === 'auth/invalid-verification-code') {
        throw new Error('Invalid authenticator code. Please try again.');
      }
      if (code === 'auth/requires-recent-login') {
        throw new Error('Please log out and sign in again before enabling 2FA.');
      }

      throw new Error('Unable to enable 2FA right now.');
    }
  };

  const disableTotpEnrollment = async () => {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    const factor = multiFactor(user).enrolledFactors.find(
      (item) => item?.factorId === TotpMultiFactorGenerator.FACTOR_ID,
    );

    if (!factor) {
      return false;
    }

    try {
      await multiFactor(user).unenroll(factor.uid);

      await syncTwoFactorProfileState(user);

      push(ref(database, 'activities'), {
        type: 'security',
        message: `2FA disabled for ${user.email || user.uid}`,
        timestamp: Date.now(),
      }).catch(() => {});
      return true;
    } catch (error) {
      const code = error?.code;

      if (code === 'auth/requires-recent-login') {
        throw new Error('Please log out and sign in again before disabling 2FA.');
      }

      throw new Error('Unable to disable 2FA right now.');
    }
  };

  const startPhoneEnrollment = async ({
    phoneNumber,
    recaptchaContainerId = 'mfa-phone-recaptcha',
  }) => {
    if (BYPASS_AUTH_ENABLED) {
      throw new Error('SMS second factor is disabled while bypass auth is enabled.');
    }

    if (!PREMIUM_MFA_ENABLED) {
      throw new Error('Premium MFA providers are disabled in this deployment. Continue with Email OTP in free mode.');
    }

    const user = auth.currentUser;
    if (!user) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    const normalizedPhone = String(phoneNumber || '').trim().replaceAll(' ', '');
    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      throw new Error('Enter the phone number in international format, for example +201234567890.');
    }

    try {
      const verifier = getMfaRecaptchaVerifier(recaptchaContainerId, 'normal');
      const session = await multiFactor(user).getSession();
      const phoneAuthProvider = new PhoneAuthProvider(auth);

      const verificationId = await phoneAuthProvider.verifyPhoneNumber(
        {
          phoneNumber: normalizedPhone,
          session,
        },
        verifier,
      );

      return {
        verificationId,
        phoneNumber: normalizedPhone,
      };
    } catch (error) {
      console.error('SMS MFA enrollment challenge failed:', error);
      throw new Error(mapPhoneMfaError(error, 'Unable to send SMS verification code right now.'));
    }
  };

  const confirmPhoneEnrollment = async ({ verificationId, verificationCode, displayName = 'SMS Phone' }) => {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    const normalizedVerificationId = String(verificationId || '').trim();
    if (!normalizedVerificationId) {
      throw new Error('Missing SMS verification session. Request a new code first.');
    }

    const smsCode = String(verificationCode || '').trim();
    if (!smsCode) {
      throw new Error('Please enter the SMS verification code.');
    }

    try {
      const credential = PhoneAuthProvider.credential(normalizedVerificationId, smsCode);
      const assertion = PhoneMultiFactorGenerator.assertion(credential);
      await multiFactor(user).enroll(assertion, displayName);

      await syncTwoFactorProfileState(user);

      push(ref(database, 'activities'), {
        type: 'security',
        message: `SMS 2FA enabled for ${user.email || user.uid}`,
        timestamp: Date.now(),
      }).catch(() => {});

      clearMfaRecaptcha();
      return true;
    } catch (error) {
      console.error('SMS MFA enrollment verification failed:', error);
      throw new Error(mapPhoneMfaError(error, 'Unable to enable SMS second factor right now.'));
    }
  };

  const disablePhoneEnrollment = async () => {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('No authenticated user found. Please sign in again.');
    }

    const phoneFactor = multiFactor(user).enrolledFactors.find(
      (item) => item?.factorId === PhoneMultiFactorGenerator.FACTOR_ID,
    );

    if (!phoneFactor) {
      return false;
    }

    try {
      await multiFactor(user).unenroll(phoneFactor.uid);
      await syncTwoFactorProfileState(user);

      push(ref(database, 'activities'), {
        type: 'security',
        message: `SMS 2FA disabled for ${user.email || user.uid}`,
        timestamp: Date.now(),
      }).catch(() => {});

      clearMfaRecaptcha();
      return true;
    } catch (error) {
      throw new Error(mapPhoneMfaError(error, 'Unable to disable SMS second factor right now.'));
    }
  };


  const toggleTwoFactorAuth = async (enabled) => {
    if (!currentUser || !currentUser.uid) throw new Error("No user logged in");
    const userRef = ref(database, `users/${currentUser.uid}`);
    await update(userRef, {
      loginOtpEnabled: enabled,
      _syncOrigin: 'web',
      updatedBy: 'user',
      updatedAt: Math.floor(Date.now() / 1000)
    });
    
    setCurrentUser(prev => ({ ...prev, loginOtpEnabled: enabled }));
    return true;
  };

  const value = {
    currentUser,
    registerUserAccount,
    login,
    logout,
    toggleTwoFactorAuth,
    otpSession,
    otpVerified,
    otpSessionReady,
    completeTotpSignIn,
    startPhoneSecondFactorSignInChallenge,
    completePhoneSecondFactorSignIn,
    verifyEmailOtp,
    resendEmailOtp,
    sendCurrentEmailVerificationLink,
    refreshCurrentUserEmailVerification,
    requestEmailChange,
    sendResetPasswordLink,
    confirmUserPasswordReset,
    updateCurrentUserPassword,
    getTwoFactorStatus,
    startTotpEnrollment,
    confirmTotpEnrollment,
    disableTotpEnrollment,
    startPhoneEnrollment,
    confirmPhoneEnrollment,
    disablePhoneEnrollment,
    clearMfaRecaptcha,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
};

