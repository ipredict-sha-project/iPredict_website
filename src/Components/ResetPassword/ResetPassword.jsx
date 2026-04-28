import React, { useState, useEffect } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import {
  Shield,
  ArrowLeft,
  Lock,
  ShieldCheck,
  Loader2,
  KeyRound,
  CheckCircle,
} from "lucide-react";
import { applyActionCode } from "firebase/auth";
import { auth } from "../../firebase";
import { useAuth } from "../../context/AuthContext";

function ResetPassword() {
  const { confirmUserPasswordReset, refreshCurrentUserEmailVerification } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [oobCode, setOobCode] = useState("");
  const [actionMode, setActionMode] = useState("resetPassword");
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const mode = searchParams.get("mode") || "resetPassword";
    setActionMode(mode);

    // Firebase redirects include oobCode for both reset password and email verification actions.
    const code = searchParams.get("oobCode");
    if (code) {
      setOobCode(code);
    } else {
      setError(
        mode === "verifyEmail"
          ? "Invalid or missing email verification token. Please request a new verification link."
          : "Invalid or missing password reset token. Please request a new password reset link.",
      );
      return;
    }

    if (mode !== "verifyEmail") {
      return;
    }

    const verifyEmailAction = async () => {
      setVerifyingEmail(true);
      setError("");

      try {
        await applyActionCode(auth, code);

        // If user is currently signed in, immediately sync profile flags in Realtime DB.
        if (typeof refreshCurrentUserEmailVerification === "function") {
          await refreshCurrentUserEmailVerification().catch(() => {});
        }

        setSuccess(true);
      } catch (err) {
        const actionCode = err?.code;
        if (actionCode === "auth/invalid-action-code") {
          setError("This verification link is invalid, expired, or already used.");
        } else {
          setError("Unable to verify email right now. Please request a new verification link.");
        }
      } finally {
        setVerifyingEmail(false);
      }
    };

    void verifyEmailAction();
  }, [searchParams, refreshCurrentUserEmailVerification]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!oobCode || actionMode !== "resetPassword") return;
    
    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      await confirmUserPasswordReset(oobCode, newPassword);
      setSuccess(true);
      
      // Redirect to sign in after 3 seconds
      setTimeout(() => {
        navigate("/", { replace: true });
      }, 3000);
    } catch (err) {
      setError(err?.message || "Failed to reset password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4 relative overflow-hidden font-sans text-slate-900">
      {/* Background Decorative Gradient */}
      <div className="absolute top-0 left-0 w-full h-96 bg-gradient-to-b from-blue-50/50 to-transparent -z-10"></div>

      {/* --- Header Section --- */}
      <div className="flex flex-col items-center mb-8">
        <div className="w-16 h-16 bg-white rounded-2xl shadow-sm border border-slate-100 flex items-center justify-center mb-6">
          <ShieldCheck className="w-8 h-8 text-blue-600" />
        </div>
        <h1 className="text-3xl font-bold text-slate-900 mb-4 tracking-tight">
          iPredict Admin System
        </h1>

        {/* Admin Access Badge */}
        <div className="flex items-center gap-2 px-4 py-1.5 bg-orange-50 border border-orange-200 rounded-full">
          <Shield className="w-3.5 h-3.5 text-orange-500 fill-orange-500" />
          <span className="text-xs font-bold text-orange-700 tracking-wide uppercase">
            Admin Access Only
          </span>
        </div>
      </div>

      {/* --- Main Card --- */}
      <div className="bg-white w-full max-w-[480px] rounded-3xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.1)] border border-slate-100 p-8 md:p-10 relative z-10 motion-fade-up">
        
        {/* Back Link */}
        {!success && (
          <Link
            to="/"
            className="flex items-center gap-2 text-slate-500 hover:text-slate-800 transition-colors mb-6 text-sm font-medium"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Sign In
          </Link>
        )}

        {/* Card Header */}
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-slate-900">
            {actionMode === "verifyEmail" ? "Verify Email Address" : "Create New Password"}
          </h2>
          <p className="text-slate-500 mt-2 text-sm">
            {actionMode === "verifyEmail"
              ? success
                ? "Your email has been verified successfully."
                : "Verifying your email using secure action code..."
              : success
                ? "Password reset successful!"
                : "Please enter your new strong password."}
          </p>
        </div>

        {/* Success State */}
        {success ? (
          <div className="flex flex-col items-center justify-center py-6 text-center space-y-4">
             <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mb-2 motion-scale-in">
                <CheckCircle className="w-8 h-8 text-emerald-500" />
             </div>
             <h3 className="text-lg font-bold text-slate-800">{actionMode === "verifyEmail" ? "Email Verified" : "Password Changed"}</h3>
             <p className="text-sm text-slate-500">
               {actionMode === "verifyEmail"
                 ? "You can now sign in and continue using your account."
                 : "Your password has been successfully updated. Redirecting you to sign in..."}
             </p>
             <Link to="/">
               <button className="mt-4 px-6 py-2 bg-blue-50 text-blue-600 text-sm font-medium rounded-lg hover:bg-blue-100 transition-colors">
                  Go to Sign in
               </button>
             </Link>
          </div>
        ) : (
          <form className="space-y-6" onSubmit={handleSubmit}>
            {/* Messages */}
            {error && (
              <div className="p-3 text-sm bg-red-50 text-red-600 border border-red-200 rounded-xl">
                {error}
              </div>
            )}

            {/* Password Fields */}
            {!oobCode ? (
              <div className="p-4 bg-orange-50 border border-orange-200 rounded-xl text-sm text-orange-700 font-medium text-center">
                 Waiting for secure token...
              </div>
            ) : actionMode === "verifyEmail" ? (
              <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700 font-medium text-center flex items-center justify-center gap-2">
                {verifyingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                {verifyingEmail ? "Verifying email..." : "Verification complete. You can sign in now."}
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-sm font-semibold text-slate-900 mb-2">
                    New Password
                  </label>
                  <div className="relative group">
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      placeholder="••••••••"
                      className="w-full h-12 px-4 pr-10 border border-slate-200 rounded-xl bg-slate-50/50 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-sm"
                    />
                    <KeyRound className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-900 mb-2">
                    Confirm New Password
                  </label>
                  <div className="relative group">
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      placeholder="••••••••"
                      className="w-full h-12 px-4 pr-10 border border-slate-200 rounded-xl bg-slate-50/50 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-sm"
                    />
                    <Lock className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
              </>
            )}

            {/* Submit Button */}
            <button 
              type="submit"
              disabled={loading || !oobCode || actionMode !== "resetPassword"}
              className="w-full h-12 bg-blue-500 hover:bg-blue-600 text-white font-medium rounded-xl shadow-lg shadow-blue-200 flex items-center justify-center gap-2 transition-all transform hover:-translate-y-0.5 disabled:opacity-70 disabled:cursor-not-allowed disabled:transform-none"
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  {actionMode === "verifyEmail" ? "Verification In Progress" : "Update Password"}
                </>
              )}
            </button>
          </form>
        )}
      </div>

      {/* --- Footer Section (Same as Forgetpass) --- */}
      <div className="mt-12 flex flex-col items-center space-y-8">
        <div className="bg-white px-5 py-2.5 rounded-full shadow-sm border border-slate-200 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-xs font-medium text-slate-500">
            All sessions are encrypted and monitored
          </span>
        </div>
        <div className="flex items-center gap-8 opacity-80">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div>
            <span className="text-xs text-slate-400 font-medium">SSL Secured</span>
          </div>
          <div className="w-px h-3 bg-slate-300"></div>
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
            <span className="text-xs text-slate-400 font-medium">256-bit Encryption</span>
          </div>
          <div className="w-px h-3 bg-slate-300"></div>
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-purple-500"></div>
            <span className="text-xs text-slate-400 font-medium">ISO 27001</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ResetPassword;
