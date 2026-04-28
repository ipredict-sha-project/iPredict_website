import React, { useState } from "react";
import {
  Shield,
  Mail,
  Eye,
  EyeOff,
  Lock,
  ArrowRight,
  ShieldCheck,
  Lock as LockIcon,
  KeyRound,
  UserPlus,
  User,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import customLogo from "../../../WhatsApp_Image_2026-04-01_at_11.53.27_PM-removebg-preview.png";

const secureStringEquals = (leftValue, rightValue) => {
  const left = String(leftValue || "");
  const right = String(rightValue || "");
  const maxLen = Math.max(left.length, right.length);
  let mismatch = left.length === right.length ? 0 : 1;

  for (let index = 0; index < maxLen; index += 1) {
    const leftCode = left.charCodeAt(index) || 0;
    const rightCode = right.charCodeAt(index) || 0;
    mismatch |= leftCode ^ rightCode;
  }

  return mismatch === 0;
};

function Signin({ portalMode = "admin" }) {
  const isUserPortal = portalMode === "user";
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaResolver, setMfaResolver] = useState(null);
  const [mfaEnrollmentId, setMfaEnrollmentId] = useState("");
  const [mfaFactorType, setMfaFactorType] = useState("totp");
  const [mfaVerificationId, setMfaVerificationId] = useState("");
  const [mfaPhoneHint, setMfaPhoneHint] = useState("");
  const [mfaChallengeBusy, setMfaChallengeBusy] = useState(false);
  const [isCreateMode, setIsCreateMode] = useState(false);
  const [fullName, setFullName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const {
    registerUserAccount,
    login,
    completeTotpSignIn,
    startPhoneSecondFactorSignInChallenge,
    completePhoneSecondFactorSignIn,
    clearMfaRecaptcha,
  } = useAuth();

  const isMfaStep = Boolean(mfaResolver) && !isCreateMode;
  const pageHeading = isUserPortal ? "User Support Portal" : "Admin Dashboard";
  const badgeText = isUserPortal ? "Support Access" : "Admin Access Only";
  const cardTitle = isUserPortal
    ? (isCreateMode ? "Create User Account" : "User Sign In")
    : "Admin Sign In";
  const cardSubtitle = isUserPortal
    ? (isCreateMode
      ? "Create your account, verify your email, then sign in securely"
      : "Sign in to create and track your support tickets")
    : "Secure access to iPredict Admin Dashboard";
  const passwordLabel = isCreateMode ? "Create Password" : "Password";
  const emailLabel = isUserPortal ? "User Email" : "Admin Email";
  const emailPlaceholder = isUserPortal ? "user@example.com" : "admin@ipredict.com";
  const passwordPlaceholder = isCreateMode
    ? "Create a strong password"
    : (isUserPortal ? "Enter your password" : "Enter your admin password");
  const restrictedTitle = isUserPortal ? "Support Access" : "Restricted Access";
  const restrictedDescription = isUserPortal
    ? "Use your user account to submit and follow up support tickets."
    : "This system is for authorized administrators only. Unauthorized access attempts will be logged and reported.";
  const footerTitle = isUserPortal ? "iPredict Support Portal" : "iPredict Admin System";

  const getPostAuthRoute = (user) => {
    if (user?.passwordResetRequired || user?.forcePasswordReset) {
      return "/force-password-reset";
    }

    return user?.role === "User" ? "/user-support" : "/dashboard";
  };

  const resetMfaStep = () => {
    clearMfaRecaptcha?.();
    setMfaResolver(null);
    setMfaEnrollmentId("");
    setMfaFactorType("totp");
    setMfaVerificationId("");
    setMfaPhoneHint("");
    setMfaChallengeBusy(false);
    setMfaCode("");
  };

  const toggleCreateMode = () => {
    if (!isUserPortal) {
      return;
    }

    resetMfaStep();
    setIsCreateMode((prev) => !prev);
    setError("");
    setSuccessMessage("");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleSignIn = async (e) => {
    e.preventDefault();
    setError("");
    setSuccessMessage("");
    setLoading(true);
    try {
      if (isUserPortal && isCreateMode) {
        const normalizedName = fullName.trim();
        if (!normalizedName) {
          throw new Error("Please enter your full name.");
        }

        if (password.length < 6) {
          throw new Error("Password must be at least 6 characters long.");
        }

        if (!secureStringEquals(password, confirmPassword)) {
          throw new Error("Password confirmation does not match.");
        }

        const created = await registerUserAccount({
          name: normalizedName,
          email,
          password,
        });

        setPassword("");
        setConfirmPassword("");
        setIsCreateMode(false);
        setSuccessMessage(
          created?.verificationSent
            ? "Account created successfully. We sent a verification link to your email. Verify it, then sign in."
            : "Account created successfully. Sign in with your new account."
        );
        return;
      }

      if (isMfaStep) {
        const result = mfaFactorType === "phone"
          ? await completePhoneSecondFactorSignIn({
              resolver: mfaResolver,
              verificationId: mfaVerificationId,
              verificationCode: mfaCode,
            })
          : await completeTotpSignIn({
              resolver: mfaResolver,
              enrollmentId: mfaEnrollmentId,
              oneTimePassword: mfaCode,
            });

        navigate(result?.otpRequired ? "/otp" : getPostAuthRoute(result?.user));
        return;
      }

      const result = await login(email, password);
      navigate(result?.otpRequired ? "/otp" : getPostAuthRoute(result?.user));
    } catch (err) {
      if (err?.code === "auth/multi-factor-auth-required") {
        const resolver = err?.resolver;
        const hints = err?.hints || resolver?.hints || [];
        const totpHint = hints.find((hint) => hint?.factorId === "totp") || null;
        const phoneHint = hints.find((hint) => hint?.factorId === "phone") || null;
        const selectedHint = totpHint || phoneHint || hints[0] || null;

        if (!selectedHint) {
          setError("2FA is enabled but no valid second factor is available.");
          return;
        }

        setMfaResolver(resolver);
        setMfaCode("");

        if (selectedHint.factorId === "phone") {
          setMfaFactorType("phone");
          setMfaEnrollmentId(selectedHint.uid || "");
          setMfaVerificationId("");
          setMfaPhoneHint(selectedHint.phoneNumber || "your phone");
          setError("Sending SMS code to your registered phone...");
          setMfaChallengeBusy(true);

          try {
            const challenge = await startPhoneSecondFactorSignInChallenge({
              resolver,
              enrollmentId: selectedHint.uid,
              recaptchaContainerId: "signin-mfa-recaptcha",
            });

            setMfaVerificationId(challenge.verificationId || "");
            setMfaPhoneHint(challenge.phoneNumber || selectedHint.phoneNumber || "your phone");
            setError(`A verification code was sent to ${challenge.phoneNumber || selectedHint.phoneNumber || "your phone"}. Enter it to continue.`);
          } catch (challengeError) {
            setError(challengeError?.message || "Unable to send SMS code right now.");
          } finally {
            setMfaChallengeBusy(false);
          }

          return;
        }

        setMfaFactorType("totp");
        setMfaEnrollmentId(selectedHint.uid || "");
        setMfaVerificationId("");
        setMfaPhoneHint("");
        setError("Enter the 2FA code from your authenticator app to continue.");
        return;
      }

      setError(err?.message || "Sign in failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleBackToPassword = () => {
    resetMfaStep();
    setError("");
  };

  const handleResendPhoneMfaCode = async () => {
    if (!mfaResolver) {
      return;
    }

    setMfaChallengeBusy(true);
    setError("Resending SMS code...");

    try {
      const challenge = await startPhoneSecondFactorSignInChallenge({
        resolver: mfaResolver,
        enrollmentId: mfaEnrollmentId,
        recaptchaContainerId: "signin-mfa-recaptcha",
      });

      setMfaVerificationId(challenge.verificationId || "");
      setMfaPhoneHint(challenge.phoneNumber || mfaPhoneHint || "your phone");
      setError(`A new code was sent to ${challenge.phoneNumber || mfaPhoneHint || "your phone"}.`);
    } catch (challengeError) {
      setError(challengeError?.message || "Unable to resend SMS code right now.");
    } finally {
      setMfaChallengeBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-900 flex flex-col items-center justify-center p-4 relative overflow-hidden font-sans text-slate-900 dark:text-white transition-colors duration-300">
      {/* Background Decorative Gradient */}
      <div className="absolute top-0 left-0 w-full h-96 bg-gradient-to-b from-blue-50/50 dark:from-blue-900/20 to-transparent -z-10"></div>

      {/* --- Header Section --- */}
      <div className="flex flex-col items-center mb-12 mt-4">
        <div className="flex flex-col items-center gap-10 mb-8 group">
          <img 
            src={customLogo}
            alt="iPredict Logo" 
            className="h-40 w-40 object-contain mb-4 transition-all duration-700 transform scale-[2] sm:scale-[2.5] origin-center group-hover:scale-[2.2] sm:group-hover:scale-[2.7] group-hover:-translate-y-2 drop-shadow-2xl" 
          />
          
        </div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-4 tracking-tight">
          {pageHeading}
        </h2>

        {/* Admin Access Badge */}
        <div className="flex items-center gap-2 px-4 py-1.5 bg-orange-50 border border-orange-200 rounded-full">
          <Shield className="w-3.5 h-3.5 text-orange-500 fill-orange-500" />
          <span className="text-xs font-bold text-orange-700 tracking-wide uppercase">
            {badgeText}
          </span>
        </div>
      </div>

      {/* --- Main Login Card --- */}
      <div className="bg-white dark:bg-slate-800 w-full max-w-[480px] rounded-3xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.1)] dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.6)] border border-slate-100 dark:border-slate-700 p-8 md:p-10 relative z-10 transition-colors">
        {/* Card Header */}
        <div className="mb-8">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{cardTitle}</h2>
              <p className="text-slate-500 dark:text-slate-400 mt-2 text-sm">
                {cardSubtitle}
              </p>
            </div>
            {isUserPortal && !isMfaStep && (
              <button
                type="button"
                onClick={toggleCreateMode}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-600 px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-700 transition-colors"
                title={isCreateMode ? "Back to sign in" : "Create account"}
              >
                <UserPlus className="w-3.5 h-3.5" />
                {isCreateMode ? "Sign In" : "Create"}
              </button>
            )}
          </div>
          {!isUserPortal && (
            <div className="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">
              Need to submit a support ticket as a user?{" "}
              <Link to="/user-login" className="text-blue-600 dark:text-blue-400 hover:underline">Use user login</Link>
            </div>
          )}
        </div>

        <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          <div className="font-semibold">Important</div>
          <div className="mt-1 leading-relaxed">
            If your account uses email verification or 2FA, the second step appears only after you sign in with the correct email and password.
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-400 text-sm rounded-xl">
            {error}
          </div>
        )}

        {successMessage && (
          <div className="mb-6 p-4 bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-300 text-sm rounded-xl">
            {successMessage}
          </div>
        )}

        {/* Login Form */}
        <form className="space-y-6" onSubmit={handleSignIn}>
          {isUserPortal && isCreateMode && (
            <div>
              <label className="block text-sm font-semibold text-slate-900 dark:text-slate-200 mb-2">
                Full Name
              </label>
              <div className="relative group">
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full h-12 px-4 pr-10 border border-slate-200 dark:border-slate-600 rounded-xl bg-slate-50/50 dark:bg-slate-700/50 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all text-sm"
                />
                <User className="w-5 h-5 text-slate-400 dark:text-slate-500 absolute right-4 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          )}

          {/* Email Field */}
          <div>
            <label className="block text-sm font-semibold text-slate-900 dark:text-slate-200 mb-2">
              {emailLabel}
            </label>
            <div className="relative group">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={emailPlaceholder}
                disabled={isMfaStep}
                className="w-full h-12 px-4 pr-10 border border-slate-200 dark:border-slate-600 rounded-xl bg-slate-50/50 dark:bg-slate-700/50 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all text-sm"
              />
              <Mail className="w-5 h-5 text-slate-400 dark:text-slate-500 absolute right-4 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {/* Password Field */}
          <div>
            <label className="block text-sm font-semibold text-slate-900 dark:text-slate-200 mb-2">
              {passwordLabel}
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={passwordPlaceholder}
                disabled={isMfaStep}
                className="w-full h-12 px-4 pr-10 border border-slate-200 dark:border-slate-600 rounded-xl bg-slate-50/50 dark:bg-slate-700/50 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
              >
                {showPassword ? (
                  <EyeOff className="w-5 h-5" />
                ) : (
                  <Eye className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>

          {isUserPortal && isCreateMode && (
            <div>
              <label className="block text-sm font-semibold text-slate-900 dark:text-slate-200 mb-2">
                Confirm Password
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm your password"
                  className="w-full h-12 px-4 pr-10 border border-slate-200 dark:border-slate-600 rounded-xl bg-slate-50/50 dark:bg-slate-700/50 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>
          )}

          {isMfaStep && (
            <div>
              <label className="block text-sm font-semibold text-slate-900 dark:text-slate-200 mb-2">
                2FA Code
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D+/g, "").slice(0, 8))}
                  placeholder="123456"
                  className="w-full h-12 px-4 pr-10 border border-slate-200 dark:border-slate-600 rounded-xl bg-slate-50/50 dark:bg-slate-700/50 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all text-sm"
                />
                <KeyRound className="w-5 h-5 text-slate-400 dark:text-slate-500 absolute right-4 top-1/2 -translate-y-1/2" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                {mfaFactorType === "phone"
                  ? `A login code was sent to ${mfaPhoneHint || "your registered phone"}.`
                  : "Open Google Authenticator (or any TOTP app) and enter the current code."}
              </p>

              {mfaFactorType === "phone" && (
                <>
                  <div id="signin-mfa-recaptcha" className="mt-3" />
                  <button
                    type="button"
                    onClick={handleResendPhoneMfaCode}
                    disabled={mfaChallengeBusy}
                    className="mt-3 text-sm font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 disabled:opacity-60"
                  >
                    {mfaChallengeBusy ? "Sending code..." : "Resend SMS code"}
                  </button>
                </>
              )}
            </div>
          )}

          {/* Remember & Forgot */}
          {!isCreateMode && (
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer">
                <div className="relative flex items-center">
                  <input
                    type="checkbox"
                    disabled={isMfaStep}
                    className="peer w-4 h-4 border-2 border-slate-300 dark:border-slate-600 rounded text-blue-600 dark:bg-slate-700 focus:ring-blue-500/50 cursor-pointer transition-colors checked:bg-blue-600 checked:border-blue-600"
                  />
                </div>
                <span className="text-sm text-slate-600 dark:text-slate-300 font-medium select-none">
                  Remember this device
                </span>
              </label>
              <Link
                to="/forgetpass"
                className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
              >
                Forgot password?
              </Link>
            </div>
          )}

          {isMfaStep && (
            <button
              type="button"
              onClick={handleBackToPassword}
              className="w-full h-11 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 font-medium rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 transition-all"
            >
              Back To Password Step
            </button>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading || (isMfaStep && mfaFactorType === "phone" && !mfaVerificationId)}
            className="w-full h-12 bg-blue-600 hover:bg-blue-700 disabled:opacity-70 disabled:hover:bg-blue-600 text-white font-medium rounded-xl shadow-lg shadow-blue-200 flex items-center justify-center gap-2 transition-all transform hover:-translate-y-0.5"
          >
            {isCreateMode ? <UserPlus className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            {loading
              ? (isCreateMode ? "Creating Account..." : (isMfaStep ? "Verifying 2FA..." : "Signing In..."))
              : (isCreateMode ? "Create Account" : (isMfaStep ? "Verify 2FA Code" : "Sign In Securely"))}
            <ArrowRight className="w-4 h-4 ml-1" />
          </button>
        </form>

        {/* Restricted Access Box */}
        <div className="mt-8 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-700 flex gap-4">
          <div className="w-10 h-10 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400">
            <LockIcon className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-200 uppercase tracking-wide mb-1">
              {restrictedTitle}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {restrictedDescription}
            </p>
          </div>
        </div>
      </div>

      {/* --- Footer Section --- */}
      <div className="mt-12 flex flex-col items-center space-y-8">
        {/* Security Pill */}
        <div className="bg-white dark:bg-slate-800 px-5 py-2.5 rounded-full shadow-sm border border-slate-200 dark:border-slate-700 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            All sessions are encrypted and monitored
          </span>
        </div>

        {/* Security Badges */}
        <div className="flex items-center gap-8 opacity-80">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div>
            <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">
              SSL Secured
            </span>
          </div>
          <div className="w-px h-3 bg-slate-300 dark:bg-slate-700"></div>
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
            <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">
              256-bit Encryption
            </span>
          </div>
          <div className="w-px h-3 bg-slate-300 dark:bg-slate-700"></div>
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-purple-500"></div>
            <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">
              ISO 27001
            </span>
          </div>
        </div>

        {/* Copyright */}
        <div className="text-center space-y-2">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-200">
            {footerTitle}
          </div>
          <div className="text-xs text-slate-400 dark:text-slate-500">
            © 2025 iPredict Technologies Inc. All rights reserved.
          </div>
          <div className="flex gap-4 justify-center text-xs text-slate-400 dark:text-slate-500 mt-2">
            <a href="#" className="hover:text-slate-600 dark:hover:text-slate-300 transition-colors">
              Privacy Policy
            </a>
            <span>•</span>
            <a href="#" className="hover:text-slate-600 dark:hover:text-slate-300 transition-colors">
              Terms of Service
            </a>
            <span>•</span>
            <a href="#" className="hover:text-slate-600 dark:hover:text-slate-300 transition-colors">
              Security
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Signin;
