import React, { useEffect, useMemo, useRef, useState } from "react";
import { database } from "../../firebase";
import { get, ref, set } from "firebase/database";
import { useAuth } from "../../context/AuthContext";
import {
  Info,
  Activity,
  Brain,
  Bell as BellIcon,
  Server,
  Database,
  Globe,
  RotateCcw,
  Save,
  Check,
  CloudLightning,
  Thermometer,
  Waves,
  Volume2,
  Wind,
  ChevronDown,
  Mail,
  KeyRound,
  Upload,
  Download,
  Shield,
  ShieldCheck,
  ShieldAlert,
  Smartphone,
  Copy,
} from "lucide-react";

const DEFAULT_SETTINGS = {
  sensorInterval: "Every 10 Seconds",
  healthInterval: "Every 30 Seconds",
  retentionDays: "90",
  realtimeMonitoring: true,
  sensitivity: "Medium",
  trendDetection: true,
  anomalyDetection: true,
  tempWeight: 35,
  vibrationWeight: 30,
  soundWeight: 20,
  airQualityWeight: 15,
  alertThreshold: "Warning & above",
  notifications: {
    systemAlerts: true,
    inApp: true,
    email: true,
    sms: false,
  },
  support: {
    firstResponseSlaMinutes: 15,
    resolutionSlaMinutes: 240,
    autoAssignOnlineAgents: true,
    allowAssistantAutoTickets: true,
    ticketAutoEscalationEnabled: true,
    ticketEscalationDelayMinutes: 30,
    quietHoursStart: "23:00",
    quietHoursEnd: "06:00",
  },
  autoEscalationEnabled: true,
  escalationDelay: "15",
  alertDedupCooldownSeconds: 120,
  commandTimeoutSeconds: 180,
  securityPolicy: {
    allowUserDeletion: true,
    allowAdminCreation: true,
    allowDeviceCommands: true,
  },
  systemMode: "Live",
  autoBackups: true,
  backupFrequency: "Daily",
  timezone: "UTC",
  language: "English",
  dateTimeFormat: "DD/MM/YYYY HH:mm:ss",
  defaultDashboardView: "Dashboard",
};

const PREMIUM_MFA_ENABLED = import.meta.env.VITE_ENABLE_PREMIUM_MFA === "true";

function Settings() {
  const {
    currentUser,
    toggleTwoFactorAuth,
    sendCurrentEmailVerificationLink,
    refreshCurrentUserEmailVerification,
    requestEmailChange,
    sendResetPasswordLink,
    getTwoFactorStatus,
    startTotpEnrollment,
    confirmTotpEnrollment,
    disableTotpEnrollment,
    startPhoneEnrollment,
    confirmPhoneEnrollment,
    disablePhoneEnrollment,
  } = useAuth();
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState("");
  const [statusTone, setStatusTone] = useState("info");
  const [newEmail, setNewEmail] = useState("");
  const [accountBusyAction, setAccountBusyAction] = useState("");
  const [accountMessage, setAccountMessage] = useState("");
  const [accountMessageTone, setAccountMessageTone] = useState("info");
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(Boolean(currentUser?.twoFactorEnabled));
  const [twoFactorSetup, setTwoFactorSetup] = useState(null);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorDisplayName, setTwoFactorDisplayName] = useState("Authenticator App");
  const [twoFactorBusyAction, setTwoFactorBusyAction] = useState("");
  const [twoFactorMessage, setTwoFactorMessage] = useState("");
  const [twoFactorMessageTone, setTwoFactorMessageTone] = useState("info");
  const [smsFactorEnabled, setSmsFactorEnabled] = useState(false);
  const [smsPhoneNumber, setSmsPhoneNumber] = useState("");
  const [smsDisplayName, setSmsDisplayName] = useState("SMS Phone");
  const [smsVerificationId, setSmsVerificationId] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [smsBusyAction, setSmsBusyAction] = useState("");
  const [smsMessage, setSmsMessage] = useState("");
  const [smsMessageTone, setSmsMessageTone] = useState("info");
  const importFileInputRef = useRef(null);

  const settingsRef = useMemo(() => ref(database, "settings/system"), []);

  useEffect(() => {
    if (newEmail) return;
    const fallbackEmail = currentUser?.pendingEmail || currentUser?.email || "";
    if (fallbackEmail) {
      setNewEmail(fallbackEmail);
    }
  }, [currentUser?.email, currentUser?.pendingEmail, newEmail]);

  useEffect(() => {
    setTwoFactorEnabled(Boolean(currentUser?.twoFactorMethod?.includes("totp")));
    setSmsFactorEnabled(Boolean(currentUser?.twoFactorMethod?.includes("sms")));

    try {
      const status = getTwoFactorStatus?.();
      if (status) {
        setTwoFactorEnabled(Boolean(status.totpFactor));
        setSmsFactorEnabled(Boolean(status.phoneFactor));
      }
    } catch {
      // Ignore transient errors while auth state settles.
    }
  }, [currentUser?.uid, currentUser?.twoFactorMethod, getTwoFactorStatus]);

  useEffect(() => {
    const loadSettings = async () => {
      try {
        const snapshot = await get(settingsRef);
        const persisted = snapshot.val();
        if (persisted) {
          setSettings({
            ...DEFAULT_SETTINGS,
            ...persisted,
            notifications: {
              ...DEFAULT_SETTINGS.notifications,
              ...(persisted.notifications || {}),
            },
            support: {
              ...DEFAULT_SETTINGS.support,
              ...(persisted.support || {}),
            },
            securityPolicy: {
              ...DEFAULT_SETTINGS.securityPolicy,
              ...(persisted.securityPolicy || {}),
            },
          });
        }
      } catch (error) {
        console.error("Failed to load settings:", error);
      } finally {
        setIsLoading(false);
      }
    };

    loadSettings();
  }, [settingsRef]);

  useEffect(() => {
    const isArabic = settings.language === "Arabic";
    document.documentElement.lang = isArabic ? "ar" : "en";
    document.documentElement.dir = isArabic ? "rtl" : "ltr";
    localStorage.setItem("ipredict_language", settings.language);
  }, [settings.language]);

  const updateSetting = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const updateNotificationSetting = (key, value) => {
    setSettings((prev) => ({
      ...prev,
      notifications: { ...prev.notifications, [key]: value },
    }));
  };

  const updateSupportSetting = (key, value) => {
    setSettings((prev) => ({
      ...prev,
      support: {
        ...(DEFAULT_SETTINGS.support || {}),
        ...(prev.support || {}),
        [key]: value,
      },
    }));
  };

  const isSuperAdmin = currentUser?.role === "Super Admin";

  const updateSecurityPolicy = (key, value) => {
    if (!isSuperAdmin) {
      setStatusTone("error");
      setStatusMessage("Only Super Admin can change security policy controls.");
      return;
    }

    setSettings((prev) => ({
      ...prev,
      securityPolicy: {
        ...(DEFAULT_SETTINGS.securityPolicy || {}),
        ...(prev.securityPolicy || {}),
        [key]: value,
      },
    }));
  };

  const handleSave = async () => {
    setStatusMessage("");
    setIsSaving(true);
    try {
      await set(settingsRef, settings);
      setStatusTone("success");
      setStatusMessage("Settings saved successfully.");
    } catch (error) {
      console.error("Failed to save settings:", error);
      setStatusTone("error");
      setStatusMessage("Failed to save settings. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setSettings(DEFAULT_SETTINGS);
    setStatusTone("info");
    setStatusMessage("Settings reset to default values. Click Save to apply.");
  };

  const normalizeImportedSettings = (candidate) => {
    const next = candidate?.settings && typeof candidate.settings === "object"
      ? candidate.settings
      : candidate;

    if (!next || typeof next !== "object") {
      throw new Error("Invalid settings file format.");
    }

    return {
      ...DEFAULT_SETTINGS,
      ...next,
      notifications: {
        ...DEFAULT_SETTINGS.notifications,
        ...(next.notifications || {}),
      },
      support: {
        ...DEFAULT_SETTINGS.support,
        ...(next.support || {}),
      },
      securityPolicy: {
        ...DEFAULT_SETTINGS.securityPolicy,
        ...(next.securityPolicy || {}),
      },
    };
  };

  const handleExportSettings = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      settings,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ipredict-settings-${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setStatusTone("success");
    setStatusMessage("Settings JSON exported successfully.");
  };

  const handleImportSettings = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const merged = normalizeImportedSettings(parsed);
      setSettings(merged);
      setStatusTone("info");
      setStatusMessage("Settings imported. Click Save to apply them.");
    } catch (error) {
      console.error("Failed to import settings:", error);
      setStatusTone("error");
      setStatusMessage("Invalid settings file. Please upload a valid JSON export.");
    } finally {
      event.target.value = "";
    }
  };

  const handleRequestEmailChange = async () => {
    setAccountMessage("");
    setAccountBusyAction("email");

    try {
      await requestEmailChange(newEmail);
      setAccountMessageTone("success");
      setAccountMessage("Verification link sent to the new email. Open it to confirm the email change.");
    } catch (error) {
      setAccountMessageTone("error");
      setAccountMessage(error?.message || "Unable to request email change right now.");
    } finally {
      setAccountBusyAction("");
    }
  };

  const handleSendResetPassword = async () => {
    setAccountMessage("");
    setAccountBusyAction("password");

    try {
      await sendResetPasswordLink();
      setAccountMessageTone("success");
      setAccountMessage("Password reset link has been sent to your current email.");
    } catch (error) {
      setAccountMessageTone("error");
      setAccountMessage(error?.message || "Unable to send password reset link right now.");
    } finally {
      setAccountBusyAction("");
    }
  };

  const handleSendEmailVerification = async () => {
    setAccountMessage("");
    setAccountBusyAction("verify_send");

    try {
      const result = await sendCurrentEmailVerificationLink();
      if (result?.alreadyVerified) {
        setAccountMessageTone("info");
        setAccountMessage("Your email is already verified.");
      } else {
        setAccountMessageTone("success");
        setAccountMessage(result?.fallbackUsed
          ? "Verification link sent using Firebase default domain. Open it from your inbox, then click Refresh Verification Status."
          : "Verification link sent to your email. Open it, then click Refresh Verification Status.");
      }
    } catch (error) {
      setAccountMessageTone("error");
      setAccountMessage(error?.message || "Unable to send verification link right now.");
    } finally {
      setAccountBusyAction("");
    }
  };

  const handleRefreshEmailVerification = async () => {
    setAccountMessage("");
    setAccountBusyAction("verify_refresh");

    try {
      const result = await refreshCurrentUserEmailVerification();
      if (result?.emailVerified) {
        setAccountMessageTone("success");
        setAccountMessage(result?.activated
          ? "Email verified and your account is now active."
          : "Email verification confirmed.");
      } else {
        setAccountMessageTone("info");
        setAccountMessage("Email is still unverified. Check your inbox and click the verification link first.");
      }
    } catch (error) {
      setAccountMessageTone("error");
      setAccountMessage(error?.message || "Unable to refresh email verification status right now.");
    } finally {
      setAccountBusyAction("");
    }
  };

  const handleStartTwoFactorSetup = async () => {
    setTwoFactorMessage("");
    setTwoFactorBusyAction("start");

    try {
      const setup = await startTotpEnrollment();
      setTwoFactorSetup(setup);
      setTwoFactorMessageTone("info");
      setTwoFactorMessage("2FA setup started. Add the secret to your authenticator app, then enter the code below.");
    } catch (error) {
      setTwoFactorMessageTone("error");
      setTwoFactorMessage(error?.message || "Unable to start 2FA setup right now.");
    } finally {
      setTwoFactorBusyAction("");
    }
  };

  const handleConfirmTwoFactorSetup = async () => {
    if (!twoFactorSetup?.secret) return;

    setTwoFactorMessage("");
    setTwoFactorBusyAction("confirm");

    try {
      await confirmTotpEnrollment({
        secret: twoFactorSetup.secret,
        oneTimePassword: twoFactorCode,
        displayName: twoFactorDisplayName,
      });

      setTwoFactorEnabled(true);
      setTwoFactorSetup(null);
      setTwoFactorCode("");
      setTwoFactorMessageTone("success");
      setTwoFactorMessage("2FA has been enabled successfully for your account.");
    } catch (error) {
      setTwoFactorMessageTone("error");
      setTwoFactorMessage(error?.message || "Unable to enable 2FA right now.");
    } finally {
      setTwoFactorBusyAction("");
    }
  };

  const handleDisableTwoFactor = async () => {
    setTwoFactorMessage("");
    setTwoFactorBusyAction("disable");

    try {
      await disableTotpEnrollment();
      setTwoFactorEnabled(false);
      setTwoFactorSetup(null);
      setTwoFactorCode("");
      setTwoFactorMessageTone("success");
      setTwoFactorMessage("2FA has been disabled for your account.");
    } catch (error) {
      setTwoFactorMessageTone("error");
      setTwoFactorMessage(error?.message || "Unable to disable 2FA right now.");
    } finally {
      setTwoFactorBusyAction("");
    }
  };

  const handleSendSmsCode = async () => {
    setSmsMessage("");
    setSmsBusyAction("send");

    try {
      const challenge = await startPhoneEnrollment({
        phoneNumber: smsPhoneNumber,
        recaptchaContainerId: "mfa-phone-recaptcha",
      });

      setSmsVerificationId(challenge?.verificationId || "");
      setSmsMessageTone("info");
      setSmsMessage(`SMS code sent to ${challenge?.phoneNumber || smsPhoneNumber}. Enter the code below to finish enrollment.`);
    } catch (error) {
      setSmsMessageTone("error");
      setSmsMessage(error?.message || "Unable to send SMS code right now.");
    } finally {
      setSmsBusyAction("");
    }
  };

  const handleConfirmSmsFactor = async () => {
    setSmsMessage("");
    setSmsBusyAction("verify");

    try {
      await confirmPhoneEnrollment({
        verificationId: smsVerificationId,
        verificationCode: smsCode,
        displayName: smsDisplayName,
      });

      setSmsFactorEnabled(true);
      setSmsCode("");
      setSmsVerificationId("");
      setSmsMessageTone("success");
      setSmsMessage("SMS second factor enabled successfully.");
    } catch (error) {
      setSmsMessageTone("error");
      setSmsMessage(error?.message || "Unable to verify SMS code right now.");
    } finally {
      setSmsBusyAction("");
    }
  };

  const handleDisableSmsFactor = async () => {
    setSmsMessage("");
    setSmsBusyAction("disable");

    try {
      await disablePhoneEnrollment();
      setSmsFactorEnabled(false);
      setSmsCode("");
      setSmsVerificationId("");
      setSmsMessageTone("success");
      setSmsMessage("SMS second factor disabled successfully.");
    } catch (error) {
      setSmsMessageTone("error");
      setSmsMessage(error?.message || "Unable to disable SMS second factor right now.");
    } finally {
      setSmsBusyAction("");
    }
  };

  const copyToClipboard = async (value) => {
    try {
      await navigator.clipboard.writeText(String(value || ""));
      setTwoFactorMessageTone("success");
      setTwoFactorMessage("Copied to clipboard.");
    } catch {
      setTwoFactorMessageTone("error");
      setTwoFactorMessage("Unable to copy. You can select and copy manually.");
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900" dir={settings.language === "Arabic" ? "rtl" : "ltr"}>
      {/* --- Main Content --- */}
      <main className="max-w-[1600px] mx-auto px-6 py-8 pb-32">
        {isLoading && (
          <div className="mb-4 text-sm text-slate-500">Loading saved settings...</div>
        )}

        {statusMessage && (
          <div
            className={`mb-4 rounded-lg border px-4 py-2 text-sm ${
              statusTone === "error"
                ? "border-red-200 bg-red-50 text-red-700"
                : statusTone === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-blue-200 bg-blue-50 text-blue-700"
            }`}
          >
            {statusMessage}
          </div>
        )}

        {/* Page Header */}
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-slate-900">Settings</h2>
          <p className="text-slate-500 mt-1">
            Configure system behavior and global preferences
          </p>
        </div>

        {/* Info Banner */}
        <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex gap-4 mb-8">
          <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <div>
            <h4 className="font-semibold text-blue-900 text-sm">
              System-Wide Configuration
            </h4>
            <p className="text-blue-700 text-sm mt-1 leading-relaxed">
              Changes made here affect system-wide behavior. Admin privileges
              required. Make sure to save your changes before leaving this page.
            </p>
          </div>
        </div>

        {/* Section: Account & Access */}
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <SectionHeader
            icon={Mail}
            title="Account & Access"
            subtitle="Manage sign-in email and account recovery"
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">Current Email</label>
              <input
                type="text"
                value={currentUser?.email || "No email linked"}
                readOnly
                className="w-full border border-slate-200 rounded-lg py-2.5 px-4 bg-slate-50 text-slate-600"
              />
              {currentUser?.pendingEmail && currentUser.pendingEmail !== currentUser.email && (
                <p className="text-xs text-orange-600">
                  Pending verification: {currentUser.pendingEmail}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">New Email</label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Enter the new email"
                className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
              />
              <p className="text-xs text-slate-500">
                A verification link will be sent before your email is changed.
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {currentUser?.emailVerified ? (
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-orange-600" />
              )}
              <span className={`text-sm font-semibold ${currentUser?.emailVerified ? "text-emerald-700" : "text-orange-700"}`}>
                {currentUser?.emailVerified ? "Email is verified" : "Email verification is pending"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Status: {currentUser?.verificationPending ? "Pending activation" : (currentUser?.status || "Active")}</span>
              <span className="text-slate-300">•</span>
              <span>Link sent: {currentUser?.emailVerificationSent ? "Yes" : "No"}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 mt-5">
            <button
              onClick={handleSendEmailVerification}
              disabled={Boolean(accountBusyAction) || !currentUser?.email || currentUser?.emailVerified}
              className="px-4 py-2.5 border border-blue-200 bg-blue-50 hover:bg-blue-100 disabled:opacity-60 text-blue-700 text-sm rounded-lg font-medium flex items-center gap-2"
            >
              <Mail className="w-4 h-4" />
              {accountBusyAction === "verify_send" ? "Sending Link..." : "Send Verification Link"}
            </button>

            <button
              onClick={handleRefreshEmailVerification}
              disabled={Boolean(accountBusyAction) || !currentUser?.email}
              className="px-4 py-2.5 border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-sm rounded-lg font-medium flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              {accountBusyAction === "verify_refresh" ? "Refreshing..." : "Refresh Verification Status"}
            </button>

            <button
              onClick={handleRequestEmailChange}
              disabled={!newEmail.trim() || Boolean(accountBusyAction)}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm rounded-lg font-medium flex items-center gap-2"
            >
              <Mail className="w-4 h-4" />
              {accountBusyAction === "email" ? "Sending Verification..." : "Change Email"}
            </button>

            <button
              onClick={handleSendResetPassword}
              disabled={Boolean(accountBusyAction)}
              className="px-4 py-2.5 border border-slate-200 hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-sm rounded-lg font-medium flex items-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              {accountBusyAction === "password" ? "Sending Reset Link..." : "Send Password Reset Link"}
            </button>
          </div>

          {accountMessage && (
            <div
              className={`mt-4 rounded-lg border px-4 py-2 text-sm ${
                accountMessageTone === "error"
                  ? "border-red-200 bg-red-50 text-red-700"
                  : accountMessageTone === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-blue-200 bg-blue-50 text-blue-700"
              }`}
            >
              {accountMessage}
            </div>
          )}
        </section>

        {/* Section: Two-Factor Authentication (Email) */}
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <SectionHeader
            icon={Shield}
            title="Two-Factor Authentication (2FA)"
            subtitle="Protect your admin account with an Email OTP code during login"
          />

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {currentUser?.loginOtpEnabled ? (
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-orange-600" />
              )}
              <span className={`text-sm font-semibold ${currentUser?.loginOtpEnabled ? "text-emerald-700" : "text-orange-700"}`}>
                {currentUser?.loginOtpEnabled ? "2FA via Email is enabled" : "2FA via Email is disabled"}
              </span>
            </div>

            <div className="flex gap-2">
              {!currentUser?.loginOtpEnabled && (
                <button
                  onClick={async () => {
                    setTwoFactorBusyAction("start");
                    try {
                      if (toggleTwoFactorAuth) {
                        await toggleTwoFactorAuth(true);
                        setAccountMessage("2FA (Email OTP) enabled successfully.");
                        setAccountMessageTone("success");
                      }
                    } catch (error) {
                      setAccountMessage(error.message);
                      setAccountMessageTone("error");
                    } finally {
                      setTwoFactorBusyAction(null);
                    }
                  }}
                  disabled={Boolean(twoFactorBusyAction)}
                  className="px-4 py-2 text-sm rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-60"
                >
                  {twoFactorBusyAction === "start" ? "Enabling..." : "Enable 2FA"}
                </button>
              )}

              {currentUser?.loginOtpEnabled && (
                <button
                  onClick={async () => {
                    setTwoFactorBusyAction("disable");
                    try {
                      if (toggleTwoFactorAuth) {
                        await toggleTwoFactorAuth(false);
                        setAccountMessage("2FA (Email OTP) disabled successfully.");
                        setAccountMessageTone("success");
                      }
                    } catch (error) {
                      setAccountMessage(error.message);
                      setAccountMessageTone("error");
                    } finally {
                      setTwoFactorBusyAction(null);
                    }
                  }}
                  disabled={Boolean(twoFactorBusyAction)}
                  className="px-4 py-2 text-sm rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-medium disabled:opacity-60"
                >
                  {twoFactorBusyAction === "disable" ? "Disabling..." : "Disable 2FA"}
                </button>
              )}
            </div>
          </div>
        </section>

        {PREMIUM_MFA_ENABLED ? (
          <>
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <SectionHeader
            icon={Smartphone}
            title="Authenticator App (TOTP)"
            subtitle="Enable app-based 2FA with Google Authenticator, Microsoft Authenticator, or Authy"
          />

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {twoFactorEnabled ? (
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-orange-600" />
              )}
              <span className={`text-sm font-semibold ${twoFactorEnabled ? "text-emerald-700" : "text-orange-700"}`}>
                {twoFactorEnabled ? "Authenticator 2FA is enabled" : "Authenticator 2FA is disabled"}
              </span>
            </div>

            <div className="flex gap-2">
              {!twoFactorEnabled && !twoFactorSetup && (
                <button
                  onClick={handleStartTwoFactorSetup}
                  disabled={Boolean(twoFactorBusyAction)}
                  className="px-4 py-2 text-sm rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-60"
                >
                  {twoFactorBusyAction === "start" ? "Starting..." : "Start Authenticator Setup"}
                </button>
              )}

              {twoFactorEnabled && (
                <button
                  onClick={handleDisableTwoFactor}
                  disabled={Boolean(twoFactorBusyAction)}
                  className="px-4 py-2 text-sm rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-medium disabled:opacity-60"
                >
                  {twoFactorBusyAction === "disable" ? "Disabling..." : "Disable Authenticator 2FA"}
                </button>
              )}
            </div>
          </div>

          {!twoFactorEnabled && twoFactorSetup && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-800 mb-2">Step 1: Add account in your authenticator app</p>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center">
                    {twoFactorSetup.qrCodeUrl ? (
                      <img
                        src={twoFactorSetup.qrCodeUrl}
                        alt="Authenticator QR"
                        className="mx-auto h-44 w-44 rounded-lg border border-slate-200 bg-white p-2"
                      />
                    ) : (
                      <p className="text-sm text-slate-500">QR code is not available. Use the secret key manually.</p>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Display Name</label>
                    <input
                      type="text"
                      value={twoFactorDisplayName}
                      onChange={(event) => setTwoFactorDisplayName(event.target.value)}
                      placeholder="Authenticator App"
                      className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Secret Key</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={twoFactorSetup.secretKey || ""}
                        readOnly
                        className="w-full border border-slate-200 rounded-lg py-2.5 px-4 bg-slate-50 text-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => copyToClipboard(twoFactorSetup.secretKey || "")}
                        className="px-3 py-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                        title="Copy secret key"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 mt-2">
                      If QR scan fails, add this secret manually in your authenticator app.
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Step 2: Enter 6-digit code</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={twoFactorCode}
                      onChange={(event) => setTwoFactorCode(event.target.value.replace(/\D+/g, "").slice(0, 6))}
                      placeholder="123456"
                      className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmTwoFactorSetup}
                      disabled={Boolean(twoFactorBusyAction) || twoFactorCode.trim().length !== 6}
                      className="px-4 py-2 text-sm rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium disabled:opacity-60"
                    >
                      {twoFactorBusyAction === "confirm" ? "Verifying..." : "Verify And Enable"}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setTwoFactorSetup(null);
                        setTwoFactorCode("");
                        setTwoFactorMessage("");
                      }}
                      disabled={Boolean(twoFactorBusyAction)}
                      className="px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium disabled:opacity-60"
                    >
                      Cancel Setup
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {twoFactorMessage && (
            <div
              className={`mt-4 rounded-lg border px-4 py-2 text-sm ${
                twoFactorMessageTone === "error"
                  ? "border-red-200 bg-red-50 text-red-700"
                  : twoFactorMessageTone === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-blue-200 bg-blue-50 text-blue-700"
              }`}
            >
              {twoFactorMessage}
            </div>
          )}

          <p className="mt-3 text-xs text-slate-500">
            Note: Authenticator App 2FA requires Google Cloud Identity Platform to be enabled for your Firebase project.
          </p>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <SectionHeader
            icon={Smartphone}
            title="SMS Second Factor"
            subtitle="Use a phone number as an additional sign-in factor with Firebase SMS verification"
          />

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {smsFactorEnabled ? (
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-orange-600" />
              )}
              <span className={`text-sm font-semibold ${smsFactorEnabled ? "text-emerald-700" : "text-orange-700"}`}>
                {smsFactorEnabled ? "SMS second factor is enabled" : "SMS second factor is disabled"}
              </span>
            </div>

            {smsFactorEnabled && (
              <button
                onClick={handleDisableSmsFactor}
                disabled={Boolean(smsBusyAction)}
                className="px-4 py-2 text-sm rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-medium disabled:opacity-60"
              >
                {smsBusyAction === "disable" ? "Disabling..." : "Disable SMS Factor"}
              </button>
            )}
          </div>

          {!smsFactorEnabled && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Phone Number (E.164)</label>
                  <input
                    type="tel"
                    value={smsPhoneNumber}
                    onChange={(event) => setSmsPhoneNumber(event.target.value)}
                    placeholder="+201234567890"
                    className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                  />
                  <p className="text-xs text-slate-500 mt-2">
                    Use international format with country code, for example +201234567890.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Display Name</label>
                  <input
                    type="text"
                    value={smsDisplayName}
                    onChange={(event) => setSmsDisplayName(event.target.value)}
                    placeholder="SMS Phone"
                    className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSendSmsCode}
                  disabled={Boolean(smsBusyAction) || !smsPhoneNumber.trim()}
                  className="px-4 py-2 text-sm rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-60"
                >
                  {smsBusyAction === "send" ? "Sending code..." : "Send SMS Code"}
                </button>
              </div>

              <div id="mfa-phone-recaptcha" className="min-h-[78px]" />

              {smsVerificationId && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Verification Code</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={smsCode}
                      onChange={(event) => setSmsCode(event.target.value.replace(/\D+/g, "").slice(0, 8))}
                      placeholder="123456"
                      className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmSmsFactor}
                    disabled={Boolean(smsBusyAction) || smsCode.trim().length < 6}
                    className="px-4 py-2 text-sm rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium disabled:opacity-60"
                  >
                    {smsBusyAction === "verify" ? "Verifying..." : "Verify And Enable SMS Factor"}
                  </button>
                </div>
              )}
            </div>
          )}

          {smsMessage && (
            <div
              className={`mt-4 rounded-lg border px-4 py-2 text-sm ${
                smsMessageTone === "error"
                  ? "border-red-200 bg-red-50 text-red-700"
                  : smsMessageTone === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-blue-200 bg-blue-50 text-blue-700"
              }`}
            >
              {smsMessage}
            </div>
          )}

          <p className="mt-3 text-xs text-slate-500">
            Ensure Phone sign-in provider and SMS Multi-factor are enabled in Firebase Authentication before using this flow.
          </p>
        </section>
          </>
        ) : (
          <section className="bg-white rounded-2xl shadow-sm border border-amber-200 p-6 mb-6">
            <SectionHeader
              icon={ShieldAlert}
              title="Premium MFA Providers"
              subtitle="Authenticator App and SMS enrollment are disabled in this free-mode deployment"
            />

            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 leading-relaxed">
              <p className="font-semibold">Current mode: Free security profile</p>
              <p className="mt-2">
                Continue using Email OTP as your second factor. To enable Authenticator App (TOTP) and SMS factors,
                set <strong>VITE_ENABLE_PREMIUM_MFA=true</strong> and configure Firebase billing/Identity Platform.
              </p>
            </div>
          </section>
        )}

        {/* Section 1: Monitoring Configuration */}
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <SectionHeader
            icon={Activity}
            title="Monitoring Configuration"
            subtitle="Configure data collection and monitoring intervals"
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
            <SelectGroup
              label="Sensor Data Collection Interval"
              value={settings.sensorInterval}
              onChange={(v) => updateSetting("sensorInterval", v)}
              options={[
                "Every 5 Seconds",
                "Every 10 Seconds",
                "Every 30 Seconds",
                "Every 1 Minute",
                "Every 5 Minutes",
              ]}
            />
            <SelectGroup
              label="Health Score Calculation Interval"
              value={settings.healthInterval}
              onChange={(v) => updateSetting("healthInterval", v)}
              options={[
                "Every 5 Seconds",
                "Every 10 Seconds",
                "Every 30 Seconds",
                "Every 1 Minute",
                "Every 5 Minutes",
              ]}
            />
            <div className="md:col-span-1">
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Data Retention Period (Days)
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={settings.retentionDays}
                  onChange={(e) => updateSetting("retentionDays", e.target.value)}
                  className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
                  days
                </span>
              </div>
            </div>
            <div className="flex items-center justify-end md:justify-start md:mt-8">
              <ToggleSwitch
                label="Enable Real-Time Monitoring"
                sublabel="Stream live data from all sensors"
                checked={settings.realtimeMonitoring}
                onChange={(v) => updateSetting("realtimeMonitoring", v)}
              />
            </div>
          </div>
        </section>

        {/* Section 2: Prediction & Intelligence */}
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <SectionHeader
            icon={Brain}
            title="Prediction & Intelligence"
            subtitle="Configure AI-powered predictive analytics and detection"
          />

          <div className="mt-6 space-y-8">
            {/* Sensitivity */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-3">
                Prediction Sensitivity Level
              </label>
              <div className="grid grid-cols-3 gap-4">
                {["Low", "Medium", "High"].map((level) => (
                  <button
                    key={level}
                    onClick={() => updateSetting("sensitivity", level)}
                    className={`py-2.5 rounded-lg text-sm font-medium transition-all ${
                      settings.sensitivity === level
                        ? "bg-blue-600 text-white shadow-md shadow-blue-200"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-400 mt-2">
                Higher sensitivity detects more potential issues but may
                increase false positives
              </p>
            </div>

            {/* Detection Toggles */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-slate-50 p-4 rounded-xl flex items-center justify-between border border-slate-100">
                <div>
                  <div className="font-medium text-slate-800 text-sm">
                    Trend-Based Degradation Detection
                  </div>
                  <div className="text-xs text-slate-500">
                    Identify gradual performance decline
                  </div>
                </div>
                <ToggleSwitch checked={settings.trendDetection} onChange={(v) => updateSetting("trendDetection", v)} simple />
              </div>
              <div className="bg-slate-50 p-4 rounded-xl flex items-center justify-between border border-slate-100">
                <div>
                  <div className="font-medium text-slate-800 text-sm">
                    Anomaly Detection
                  </div>
                  <div className="text-xs text-slate-500">
                    Detect unusual patterns in sensor data
                  </div>
                </div>
                <ToggleSwitch checked={settings.anomalyDetection} onChange={(v) => updateSetting("anomalyDetection", v)} simple />
              </div>
            </div>

            {/* Health Score Weights - Range Sliders */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-4">
                Health Score Weighting Configuration
              </label>
              <div className="space-y-6 bg-slate-50 p-6 rounded-xl border border-slate-100">
                <RangeSlider
                  icon={Thermometer}
                  color="text-red-500"
                  label="Temperature"
                  value={settings.tempWeight}
                  onChange={(v) => updateSetting("tempWeight", v)}
                />
                <RangeSlider
                  icon={Activity}
                  color="text-orange-500"
                  label="Vibration"
                  value={settings.vibrationWeight}
                  onChange={(v) => updateSetting("vibrationWeight", v)}
                />
                <RangeSlider
                  icon={Volume2}
                  color="text-yellow-500"
                  label="Sound"
                  value={settings.soundWeight}
                  onChange={(v) => updateSetting("soundWeight", v)}
                />
                <RangeSlider
                  icon={Wind}
                  color="text-blue-500"
                  label="Air Quality"
                  value={settings.airQualityWeight}
                  onChange={(v) => updateSetting("airQualityWeight", v)}
                />

                <div className="pt-4 mt-4 border-t border-slate-200">
                  <div className="flex justify-between text-sm font-medium mb-2">
                    <span>Total Weight</span>
                    <span
                      className={`${settings.tempWeight + settings.vibrationWeight + settings.soundWeight + settings.airQualityWeight === 100 ? "text-emerald-600" : "text-orange-600"}`}
                    >
                      {settings.tempWeight +
                        settings.vibrationWeight +
                        settings.soundWeight +
                        settings.airQualityWeight}
                      %
                    </span>
                  </div>
                  <div className="h-2 bg-blue-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${
                        settings.tempWeight +
                          settings.vibrationWeight +
                          settings.soundWeight +
                          settings.airQualityWeight ===
                        100
                          ? "bg-emerald-500"
                          : "bg-orange-500"
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          (settings.tempWeight +
                            settings.vibrationWeight +
                            settings.soundWeight +
                            settings.airQualityWeight) /
                            1,
                        )}%`,
                      }}
                    ></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Alerts & Notifications */}
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <SectionHeader
            icon={BellIcon}
            title="Alerts & Notifications"
            subtitle="Configure alert delivery and notification channels"
          />

          <div className="mt-6 space-y-6">
            <div>
              <SelectGroup
                label="Alert Severity Threshold"
                value={settings.alertThreshold}
                onChange={(v) => updateSetting("alertThreshold", v)}
                options={[
                  "Critical only",
                  "Warning & above",
                  "Info & above",
                  "All alerts",
                ]}
              />
              <p className="text-xs text-slate-400 mt-2">
                Only alerts at or above this threshold will trigger
                notifications
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-3">
                Notification Channels
              </label>
              <div className="bg-slate-50 rounded-xl border border-slate-100 divide-y divide-slate-100">
                <NotificationRow
                  label="Enable System Alerts"
                  sub="Master switch for all alert notifications"
                  checked={settings.notifications.systemAlerts}
                  onChange={(v) => updateNotificationSetting("systemAlerts", v)}
                />
                <NotificationRow
                  label="In-App Notifications"
                  sub="Show alerts in the dashboard"
                  checked={settings.notifications.inApp}
                  onChange={(v) => updateNotificationSetting("inApp", v)}
                />
                <NotificationRow
                  label="Email Notifications"
                  sub="Send alerts via email"
                  checked={settings.notifications.email}
                  onChange={(v) => updateNotificationSetting("email", v)}
                />
                <NotificationRow
                  label="SMS Notifications"
                  sub="Send critical alerts via SMS"
                  checked={settings.notifications.sms}
                  onChange={(v) => updateNotificationSetting("sms", v)}
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Alert Escalation Delay
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  value={settings.escalationDelay}
                  onChange={(e) => updateSetting("escalationDelay", e.target.value)}
                  className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
                  minutes
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-2">
                Time to wait before escalating unacknowledged alerts
              </p>
            </div>

            <div className="bg-slate-50 rounded-xl border border-slate-100 p-4">
              <ToggleSwitch
                label="Enable Auto Escalation"
                sublabel="Automatically escalate unacknowledged alerts after the configured delay"
                checked={settings.autoEscalationEnabled}
                onChange={(v) => updateSetting("autoEscalationEnabled", v)}
              />
            </div>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <SectionHeader
            icon={ShieldCheck}
            title="Support SLA & Routing"
            subtitle="Configure ticket response targets and support queue automation"
          />

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                First Response SLA
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  value={settings.support?.firstResponseSlaMinutes ?? 15}
                  onChange={(e) => updateSupportSetting("firstResponseSlaMinutes", Number(e.target.value || 15))}
                  className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
                  minutes
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-2">Target time to start handling newly created tickets.</p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Resolution SLA
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="5"
                  value={settings.support?.resolutionSlaMinutes ?? 240}
                  onChange={(e) => updateSupportSetting("resolutionSlaMinutes", Number(e.target.value || 240))}
                  className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
                  minutes
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-2">Maximum expected time to resolve standard support tickets.</p>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
              <ToggleSwitch
                label="Auto-Assign Online Agent"
                sublabel="Assign new tickets automatically to the first online support admin"
                checked={Boolean(settings.support?.autoAssignOnlineAgents)}
                onChange={(v) => updateSupportSetting("autoAssignOnlineAgents", v)}
              />
            </div>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
              <ToggleSwitch
                label="Assistant Auto Ticket Creation"
                sublabel="Allow support assistant to create tickets from chat when no live agent is available"
                checked={Boolean(settings.support?.allowAssistantAutoTickets)}
                onChange={(v) => updateSupportSetting("allowAssistantAutoTickets", v)}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Quiet Hours Start
              </label>
              <input
                type="time"
                value={settings.support?.quietHoursStart || "23:00"}
                onChange={(e) => updateSupportSetting("quietHoursStart", e.target.value)}
                className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Quiet Hours End
              </label>
              <input
                type="time"
                value={settings.support?.quietHoursEnd || "06:00"}
                onChange={(e) => updateSupportSetting("quietHoursEnd", e.target.value)}
                className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
              />
            </div>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <SectionHeader
            icon={CloudLightning}
            title="Operations Automation"
            subtitle="Tune automation behavior for alerts, commands, and support escalation"
          />

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Alert Dedup Cooldown
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="15"
                  value={settings.alertDedupCooldownSeconds ?? 120}
                  onChange={(e) => updateSetting("alertDedupCooldownSeconds", Number(e.target.value || 120))}
                  className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
                  seconds
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-2">Suppress duplicate alerts with same signature during this window.</p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Command Timeout
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="30"
                  value={settings.commandTimeoutSeconds ?? 180}
                  onChange={(e) => updateSetting("commandTimeoutSeconds", Number(e.target.value || 180))}
                  className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
                  seconds
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-2">Pending commands are marked failed after this timeout if no acknowledgement is received.</p>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
              <ToggleSwitch
                label="Ticket Auto Escalation"
                sublabel="Auto-escalate High priority tickets that are not progressing"
                checked={Boolean(settings.support?.ticketAutoEscalationEnabled)}
                onChange={(v) => updateSupportSetting("ticketAutoEscalationEnabled", v)}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Ticket Escalation Delay
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="5"
                  value={settings.support?.ticketEscalationDelayMinutes ?? 30}
                  onChange={(e) => updateSupportSetting("ticketEscalationDelayMinutes", Number(e.target.value || 30))}
                  className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-slate-700"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
                  minutes
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-2">Elapsed time before auto-escalation for open High priority tickets.</p>
            </div>
          </div>
        </section>

        {/* Split Section: System Mode & Backup */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          {/* System Mode */}
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-col h-full">
            <SectionHeader
              icon={Server}
              title="System Mode"
              subtitle="Configure system operation mode"
            />

            <div className="mt-6 space-y-3 flex-1">
              <ModeCard
                title="Demo Mode"
                desc="Use simulated data for testing and demonstrations"
                active={settings.systemMode === "Demo"}
                onClick={() => updateSetting("systemMode", "Demo")}
              />
              <ModeCard
                title="Live Mode"
                desc="Connect to real sensors and process live data"
                active={settings.systemMode === "Live"}
                onClick={() => updateSetting("systemMode", "Live")}
              />
              <ModeCard
                title="Maintenance Mode"
                desc="Disable monitoring during system maintenance"
                active={settings.systemMode === "Maintenance"}
                onClick={() => updateSetting("systemMode", "Maintenance")}
              />
            </div>
          </section>

          {/* Backup & Recovery */}
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-col h-full">
            <SectionHeader
              icon={Database}
              title="Backup & Recovery"
              subtitle="Manage system backups and restore"
            />

            <div className="mt-6 space-y-6 flex-1">
              <div className="bg-slate-50 p-4 rounded-xl flex items-center justify-between border border-slate-100">
                <div>
                  <div className="font-medium text-slate-800 text-sm">
                    Enable Automatic Backups
                  </div>
                  <div className="text-xs text-slate-500">
                    Automatically backup system data
                  </div>
                </div>
                <ToggleSwitch checked={settings.autoBackups} onChange={(v) => updateSetting("autoBackups", v)} simple />
              </div>

              <SelectGroup
                label="Backup Frequency"
                value={settings.backupFrequency}
                onChange={(v) => updateSetting("backupFrequency", v)}
                options={["Every Hour", "Daily", "Weekly", "Monthly"]}
              />

              <div className="space-y-3 pt-2">
                <button className="w-full py-2.5 border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2 bg-white">
                  <Database className="w-4 h-4" /> Create Manual Backup
                </button>
                <button className="w-full py-2.5 border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2 bg-white">
                  <RotateCcw className="w-4 h-4" /> Restore from Backup
                </button>
                <button
                  onClick={handleExportSettings}
                  className="w-full py-2.5 border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2 bg-white"
                >
                  <Download className="w-4 h-4" /> Export Settings JSON
                </button>
                <button
                  onClick={() => importFileInputRef.current?.click()}
                  className="w-full py-2.5 border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2 bg-white"
                >
                  <Upload className="w-4 h-4" /> Import Settings JSON
                </button>
                <input
                  ref={importFileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImportSettings}
                  className="hidden"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Section 6: General */}
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-8">
          <SectionHeader
            icon={Globe}
            title="General"
            subtitle="Configure regional and display preferences"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
            <SelectGroup
              label="System Timezone"
              value={settings.timezone}
              onChange={(v) => updateSetting("timezone", v)}
              options={[
                "UTC",
                "UTC+1 (CET)",
                "UTC+2 (EET)",
                "UTC+3 (EEST)",
                "UTC+5:30 (IST)",
                "UTC+8 (CST)",
                "UTC+9 (JST)",
                "UTC-5 (EST)",
                "UTC-6 (CST)",
                "UTC-7 (MST)",
                "UTC-8 (PST)",
              ]}
            />
            <SelectGroup
              label="Language"
              value={settings.language}
              onChange={(v) => updateSetting("language", v)}
              options={[
                "English",
                "Arabic",
                "Spanish",
                "French",
                "German",
                "Chinese",
                "Japanese",
                "Hindi",
                "Portuguese",
                "Russian",
              ]}
            />
            <SelectGroup
              label="Date & Time Format"
              value={settings.dateTimeFormat}
              onChange={(v) => updateSetting("dateTimeFormat", v)}
              options={[
                "DD/MM/YYYY HH:mm:ss",
                "MM/DD/YYYY HH:mm:ss",
                "YYYY-MM-DD HH:mm:ss",
                "DD-MMM-YYYY HH:mm",
                "MMM DD, YYYY h:mm A",
              ]}
            />
            <SelectGroup
              label="Default Dashboard View"
              value={settings.defaultDashboardView}
              onChange={(v) => updateSetting("defaultDashboardView", v)}
              options={[
                "Dashboard",
                "Devices",
                "Sensors",
                "Alerts",
                "Analytics",
              ]}
            />
          </div>
        </section>

        {isSuperAdmin && (
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-8">
            <SectionHeader
              icon={ShieldCheck}
              title="Super Admin Security Policy"
              subtitle="Control high-risk operations for user and command management"
            />

            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              <ToggleSwitch
                label="Allow User Deletion"
                sublabel="When disabled, deleting users is blocked across the system"
                checked={Boolean(settings.securityPolicy?.allowUserDeletion)}
                onChange={(value) => updateSecurityPolicy("allowUserDeletion", value)}
              />

              <ToggleSwitch
                label="Allow Admin Creation"
                sublabel="When disabled, creating new Admin or Super Admin accounts is blocked"
                checked={Boolean(settings.securityPolicy?.allowAdminCreation)}
                onChange={(value) => updateSecurityPolicy("allowAdminCreation", value)}
              />

              <div className="md:col-span-2">
                <ToggleSwitch
                  label="Allow Device Commands"
                  sublabel="When disabled, command queue actions are blocked for all admins"
                  checked={Boolean(settings.securityPolicy?.allowDeviceCommands)}
                  onChange={(value) => updateSecurityPolicy("allowDeviceCommands", value)}
                />
              </div>
            </div>
          </section>
        )}
      </main>

      {/* --- Footer Action Bar --- */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 p-4 z-20 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <button onClick={handleReset} className="flex items-center gap-2 text-slate-600 font-medium hover:text-slate-900 px-4 py-2 rounded-lg hover:bg-slate-50 transition-colors">
            <RotateCcw className="w-4 h-4" /> Reset to Default
          </button>

          <button onClick={handleSave} disabled={isSaving || isLoading} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium px-6 py-2.5 rounded-lg shadow-sm shadow-blue-200 transition-all">
            <Save className="w-4 h-4" /> {isSaving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Helper Components ---

function SectionHeader({ icon: IconComponent, title, subtitle }) {
  return (
    <div className="flex gap-4">
      <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center shrink-0">
        {React.createElement(IconComponent, { className: "w-5 h-5 text-indigo-600" })}
      </div>
      <div>
        <h3 className="font-bold text-slate-900 text-lg">{title}</h3>
        <p className="text-sm text-slate-500">{subtitle}</p>
      </div>
    </div>
  );
}

function InputGroup({ label }) {
  return (
    <div className="w-full">
      <label className="block text-sm font-medium text-slate-700 mb-2">
        {label}
      </label>
      <input
        type="text"
        className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none transition-all"
      />
    </div>
  );
}

function SelectGroup({ label, options = [], required = false, value = "", onChange }) {
  return (
    <div className="w-full">
      <label className="block text-sm font-medium text-slate-700 mb-2">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      <div className="relative">
        <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4 pointer-events-none" />
        <select
          value={value}
          onChange={(e) => onChange && onChange(e.target.value)}
          className="w-full border border-slate-200 rounded-lg py-2.5 px-4 pr-10 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm text-slate-900 bg-white appearance-none cursor-pointer"
        >
          <option value="">Select {label}</option>
          {options.map((opt, idx) => (
            <option key={idx} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function RangeSlider({ icon: _Icon, color, label, value = 30, onChange }) {
  return (
    <div>
      <div className="flex justify-between items-center mb-3">
        <div className="flex items-center gap-2">
          {React.createElement(_Icon, { className: `w-4 h-4 ${color}` })}
          <span className="text-sm font-medium text-slate-700">{label}</span>
        </div>
        <span className="text-sm font-bold text-blue-600">{value}%</span>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        value={value}
        aria-label={`${label} weight`}
        onChange={(e) => onChange && onChange(parseInt(e.target.value, 10))}
        className="w-full h-2 bg-slate-200 rounded-full appearance-none cursor-pointer accent-blue-600"
      />
    </div>
  );
}

function ToggleSwitch({ label, sublabel, checked, simple = false, onChange }) {
  return (
    <div
      className={`flex items-center justify-between ${simple ? "" : "bg-slate-50 p-4 rounded-xl border border-slate-200"}`}
    >
      {!simple && (
        <div className="mr-4">
          <div className="font-medium text-slate-800 text-sm">{label}</div>
          {sublabel && (
            <div className="text-xs text-slate-500 mt-0.5">{sublabel}</div>
          )}
        </div>
      )}

      <label className="relative inline-flex items-center cursor-pointer">
        <input
          type="checkbox"
          className="sr-only peer"
          checked={checked}
          onChange={(e) => onChange && onChange(e.target.checked)}
        />
        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-100 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
      </label>
    </div>
  );
}

function WeightBar({ icon: _Icon, color, label, percent }) {
  return (
    <div>
      <div className="flex justify-between items-center mb-2">
        <div className="flex items-center gap-2">
          {React.createElement(_Icon, { className: `w-4 h-4 ${color}` })}
          <span className="text-sm font-medium text-slate-700">{label}</span>
        </div>
        <span className="text-sm font-bold text-blue-600">{percent}%</span>
      </div>
      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
        <div className={`h-full bg-slate-200 w-full relative`}>
          <div
            style={{ width: `${percent}%` }}
            className={`absolute top-0 left-0 h-full bg-current ${color.replace("text", "bg")}`}
          ></div>
        </div>
      </div>
    </div>
  );
}

function NotificationRow({ label, sub, checked, onChange }) {
  return (
    <div className="flex items-center justify-between p-4">
      <div>
        <div className="text-sm font-medium text-slate-800">{label}</div>
        <div className="text-xs text-slate-500">{sub}</div>
      </div>
      <ToggleSwitch checked={checked} onChange={onChange} simple />
    </div>
  );
}

function ModeCard({ title, desc, active, onClick }) {
  return (
    <div
      onClick={onClick}
      className={`p-4 rounded-xl border cursor-pointer transition-all ${
        active
          ? "bg-blue-600 border-blue-600 text-white shadow-lg shadow-blue-200"
          : "bg-slate-50 border-slate-100 hover:border-blue-300 hover:bg-white text-slate-700"
      }`}
    >
      <div className="font-semibold text-sm mb-1">{title}</div>
      <div className={`text-xs ${active ? "text-blue-100" : "text-slate-500"}`}>
        {desc}
      </div>
    </div>
  );
}

export default Settings;
