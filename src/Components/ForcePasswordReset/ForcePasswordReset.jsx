import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Lock, KeyRound, CheckCircle, AlertTriangle, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

function ForcePasswordReset() {
  const navigate = useNavigate();
  const { currentUser, updateCurrentUserPassword, logout } = useAuth();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const nextRoute = useMemo(() => {
    if (currentUser?.role === 'User') return '/user-support';
    return '/dashboard';
  }, [currentUser?.role]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      await updateCurrentUserPassword(newPassword);
      setSuccess('Password updated successfully. Redirecting...');
      window.setTimeout(() => {
        navigate(nextRoute, { replace: true });
      }, 900);
    } catch (err) {
      setError(err?.message || 'Unable to update password right now.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 relative overflow-hidden font-sans text-slate-900">
      <div className="absolute top-0 left-0 w-full h-96 bg-gradient-to-b from-blue-50/50 to-transparent -z-10" />

      <div className="w-full max-w-[520px] rounded-3xl border border-slate-100 bg-white p-8 md:p-10 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.1)] motion-fade-up">
        <div className="mb-8">
          <div className="w-14 h-14 rounded-2xl border border-orange-200 bg-orange-50 flex items-center justify-center mb-5">
            <Shield className="w-7 h-7 text-orange-600" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Security Update Required</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Your account is marked to reset password on first login. Please set a new password to continue.
          </p>
        </div>

        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5" />
          <span>You cannot access dashboard pages until this step is completed.</span>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 flex items-center gap-2">
            <CheckCircle className="w-4 h-4" />
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-2">New Password</label>
            <div className="relative">
              <input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
                placeholder="Enter a strong password"
                className="w-full h-12 rounded-xl border border-slate-200 bg-slate-50/60 px-4 pr-10 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              <KeyRound className="w-5 h-5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-2">Confirm New Password</label>
            <div className="relative">
              <input
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
                placeholder="Re-enter your new password"
                className="w-full h-12 rounded-xl border border-slate-200 bg-slate-50/60 px-4 pr-10 text-sm outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              <Lock className="w-5 h-5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full h-12 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-70 flex items-center justify-center gap-2"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Updating Password...
              </>
            ) : (
              'Update Password and Continue'
            )}
          </button>
        </form>

        <button
          type="button"
          onClick={logout}
          className="mt-5 w-full h-11 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

export default ForcePasswordReset;
