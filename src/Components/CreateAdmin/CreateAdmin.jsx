import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldPlus, UserPlus, Mail, Lock, BadgeCheck, ArrowRight, RefreshCcw, Users, Clock3 } from 'lucide-react';
import { onValue, ref } from 'firebase/database';
import { database } from '../../firebase';
import { useData } from '../../context/DataContext';

function CreateAdmin() {
  const navigate = useNavigate();
  const { users, createAdmin } = useData();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('Admin');
  const [loginOtpEnabled, setLoginOtpEnabled] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [inviteFeed, setInviteFeed] = useState([]);

  useEffect(() => {
    const invitesRef = ref(database, 'admin_invites');
    const unsubscribe = onValue(invitesRef, (snapshot) => {
      const rawValue = snapshot.val() || {};
      const normalized = Object.entries(rawValue)
        .map(([uid, invite]) => ({
          uid,
          name: invite?.name || 'Unknown',
          email: invite?.email || '',
          role: invite?.role || 'Admin',
          status: invite?.status || 'Created',
          verificationSent: Boolean(invite?.verificationSent),
          emailjsSent: Boolean(invite?.emailjsSent),
          loginOtpEnabled: Boolean(invite?.loginOtpEnabled),
          createdAt: invite?.createdAt || 0,
        }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      setInviteFeed(normalized);
    });

    return unsubscribe;
  }, []);

  const recentAdmins = useMemo(
    () => users.filter((user) => user.role === 'Admin' || user.role === 'Super Admin').slice(0, 6),
    [users],
  );

  const resetForm = () => {
    setName('');
    setEmail('');
    setPassword('');
    setRole('Admin');
    setLoginOtpEnabled(true);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (!name.trim() || !email.trim() || !password.trim()) {
      setError('Please fill name, email, and password.');
      return;
    }

    if (password.trim().length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setCreating(true);
    try {
      const result = await createAdmin({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
        loginOtpEnabled,
      });

      setSuccess(
        result?.verificationSent
          ? `Admin account created for ${email.trim()}. Verification email sent.`
          : `Admin account created for ${email.trim()}. Verification email could not be sent.`,
      );
      resetForm();
    } catch (err) {
      setError(err?.message || 'Unable to create admin right now.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold uppercase tracking-[0.25em] text-blue-700">
              <ShieldPlus className="h-3.5 w-3.5" />
              Admin onboarding
            </div>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Create Admin</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-500 dark:text-slate-300">
              Create a new admin, send verification by Firebase Auth, and deliver onboarding email through EmailJS.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/users')}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Users className="h-4 w-4" />
            Back to Users
          </button>
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-700 dark:bg-slate-900">
            <div className="mb-6">
              <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">New Admin Details</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">
                The form writes directly into Firebase and keeps the admin list live.
              </p>
            </div>

            {error && (
              <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            )}

            {success && (
              <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                {success}
              </div>
            )}

            <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit}>
              <label className="sm:col-span-1">
                <span className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-200">Full name</span>
                <div className="relative">
                  <input
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Admin name"
                    className="h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 pr-11 text-sm outline-none transition focus:border-blue-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:bg-slate-800"
                  />
                  <UserPlus className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                </div>
              </label>

              <label className="sm:col-span-1">
                <span className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-200">Email address</span>
                <div className="relative">
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="admin@example.com"
                    className="h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 pr-11 text-sm outline-none transition focus:border-blue-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:bg-slate-800"
                  />
                  <Mail className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                </div>
              </label>

              <label className="sm:col-span-1">
                <span className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-200">Password</span>
                <div className="relative">
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="At least 6 characters"
                    className="h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 pr-11 text-sm outline-none transition focus:border-blue-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:bg-slate-800"
                  />
                  <Lock className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                </div>
              </label>

              <label className="sm:col-span-1">
                <span className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-200">Role</span>
                <select
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                  className="h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm outline-none transition focus:border-blue-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
                >
                  <option value="Admin">Admin</option>
                  <option value="Super Admin">Super Admin</option>
                </select>
              </label>

              <label className="sm:col-span-2 flex items-center justify-between gap-4 rounded-2xl border border-blue-100 bg-blue-50 px-4 py-4 dark:border-blue-900/60 dark:bg-blue-950/35">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Require email OTP on first login</div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">
                    The new admin must verify the login code sent by EmailJS before reaching the dashboard.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={loginOtpEnabled}
                  onChange={(event) => setLoginOtpEnabled(event.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-600"
                />
              </label>

              <div className="sm:col-span-2 flex flex-wrap gap-3 pt-2">
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {creating ? 'Creating...' : 'Create Admin'}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RefreshCcw className="h-4 w-4" />
                  Reset Form
                </button>
              </div>
            </form>
          </section>

          <aside className="space-y-6">
            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Recent admin accounts</h3>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">Live data from Firebase users collection.</p>
                </div>
                <BadgeCheck className="h-5 w-5 text-emerald-500" />
              </div>

              <div className="mt-5 space-y-3">
                {recentAdmins.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-400">
                    No admins found yet.
                  </div>
                ) : (
                  recentAdmins.map((admin) => (
                    <div key={admin.id} className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{admin.name}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-300">{admin.email}</div>
                        </div>
                        <span className="rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-900/45 dark:text-blue-200">
                          {admin.role}
                        </span>
                      </div>
                      <div className="mt-2 text-xs text-slate-500 dark:text-slate-300">
                        Status: {admin.verificationPending ? 'Pending verification' : admin.status || 'Active'}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Clock3 className="h-4 w-4 text-blue-500" />
                Live invite feed
              </div>
              <div className="mt-4 space-y-3">
                {inviteFeed.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-400">
                    No invite records yet.
                  </div>
                ) : (
                  inviteFeed.slice(0, 5).map((invite) => (
                    <div key={invite.uid} className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-800">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">{invite.name}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-300">{invite.email}</div>
                        </div>
                        <span className="text-xs font-semibold text-emerald-600">
                          {invite.status}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-300">
                        <span>Verification: {invite.verificationSent ? 'Sent' : 'Pending'}</span>
                        <span>EmailJS: {invite.emailjsSent ? 'Sent' : 'Not sent'}</span>
                        <span>OTP: {invite.loginOtpEnabled ? 'Enabled' : 'Disabled'}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}

export default CreateAdmin;
