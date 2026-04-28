import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Clock3, Mail, RefreshCcw, ShieldCheck, KeyRound } from 'lucide-react';
import { onValue, ref } from 'firebase/database';
import { database } from '../../firebase';
import { useAuth } from '../../context/AuthContext';
import { formatOtpCountdown, maskEmail } from '../../utils/otp';

function Otp() {
  const navigate = useNavigate();
  const { currentUser, otpSession, otpVerified, otpSessionReady, verifyEmailOtp, resendEmailOtp } = useAuth();
  const [session, setSession] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const liveSession = session || otpSession;

  const getPostAuthRoute = (user) => {
    if (user?.passwordResetRequired || user?.forcePasswordReset) {
      return '/force-password-reset';
    }

    return user?.role === 'User' ? '/user-support' : '/dashboard';
  };

  useEffect(() => {
    if (!currentUser?.uid) {
      navigate('/', { replace: true });
      return undefined;
    }

    const sessionRef = ref(database, `otp_sessions/${currentUser.uid}`);
    const unsubscribe = onValue(sessionRef, (snapshot) => {
      setSession(snapshot.val() || null);
    });

    return unsubscribe;
  }, [currentUser?.uid, navigate]);

  useEffect(() => {
    if (currentUser && otpVerified) {
      navigate(getPostAuthRoute(currentUser), { replace: true });
    }
  }, [currentUser, navigate, otpVerified]);

  const isExpired = useMemo(() => {
    if (!liveSession?.expiresAt) {
      return false;
    }

    return Number(liveSession.expiresAt) <= Math.floor(Date.now() / 1000);
  }, [liveSession]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);

    try {
      await verifyEmailOtp(code);
      setSuccess('Code verified successfully. Redirecting now.');
      navigate(getPostAuthRoute(currentUser), { replace: true });
    } catch (err) {
      setError(err?.message || 'Unable to verify the code right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setSuccess('');
    setResending(true);

    try {
      await resendEmailOtp();
      setCode('');
      setSuccess('A new code was sent to your email inbox.');
    } catch (err) {
      setError(err?.message || 'Unable to resend the code right now.');
    } finally {
      setResending(false);
    }
  };

  if (!currentUser) {
    return null;
  }

  if (!otpSessionReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center px-4 py-10">
        <div className="rounded-2xl border border-white/10 bg-white/5 px-6 py-4 text-sm text-slate-200">
          Loading OTP session...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center px-4 py-10 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(59,130,246,0.22),_transparent_45%),radial-gradient(circle_at_bottom_right,_rgba(14,165,233,0.18),_transparent_36%)]" />
      <div className="relative z-10 w-full max-w-xl">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-400/30 bg-cyan-500/10 text-cyan-300 shadow-lg shadow-cyan-950/30">
            <ShieldCheck className="h-8 w-8" />
          </div>
          <p className="text-xs uppercase tracking-[0.35em] text-cyan-300/80">Email OTP Verification</p>
          <h1 className="mt-3 text-3xl font-bold">Enter the code we sent to your inbox</h1>
          <p className="mt-2 text-sm text-slate-300">
            This step is powered by Firebase session data and the EmailJS delivery service.
          </p>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/5 p-6 shadow-2xl shadow-slate-950/40 backdrop-blur-xl md:p-8">
          <div className="mb-5 rounded-2xl border border-cyan-400/20 bg-cyan-400/10 px-4 py-3 text-sm text-cyan-100">
            <div className="font-semibold">Current account</div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-cyan-50/90">
              <Mail className="h-4 w-4" />
              <span>{maskEmail(currentUser.email || liveSession?.email || '')}</span>
              {liveSession?.expiresAt ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs">
                  <Clock3 className="h-3.5 w-3.5" />
                  Expires in {formatOtpCountdown(liveSession.expiresAt)}
                </span>
              ) : null}
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
              {error}
            </div>
          )}

          {success && (
            <div className="mb-4 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
              {success}
            </div>
          )}

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-100">6-digit code</label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\s+/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="h-12 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 pr-11 text-lg tracking-[0.35em] text-center font-semibold text-white outline-none transition focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/20"
                />
                <KeyRound className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-cyan-300" />
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Check the email address above and enter the code exactly as sent.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting || isExpired}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-500 px-4 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {submitting ? 'Verifying...' : 'Verify OTP'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-300">
            <span>Didn’t get the code?</span>
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 font-medium text-white transition hover:border-cyan-400/40 hover:bg-white/5 disabled:opacity-60"
            >
              <RefreshCcw className="h-4 w-4" />
              {resending ? 'Sending...' : 'Resend code'}
            </button>
          </div>

          {isExpired && (
            <div className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
              This code expired. Resend a new one to continue.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Otp;
