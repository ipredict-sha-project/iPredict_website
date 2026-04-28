import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, LifeBuoy, User, Clock, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { fetchUserPortalSummary } from '../../api/userPortalApi';

function UserHome() {
  const { currentUser } = useAuth();
  const [summary, setSummary] = useState({
    total: 0,
    open: 0,
    inProgress: 0,
    resolved: 0,
    connectedAdmins: 0,
    connectedAdminNames: [],
  });
  const [loadingSummary, setLoadingSummary] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const loadSummary = async () => {
      if (!currentUser?.uid) {
        setSummary({
          total: 0,
          open: 0,
          inProgress: 0,
          resolved: 0,
          connectedAdmins: 0,
          connectedAdminNames: [],
        });
        setLoadingSummary(false);
        return;
      }

      setLoadingSummary(true);
      try {
        const result = await fetchUserPortalSummary({ uid: currentUser.uid });
        if (!cancelled) {
          setSummary(result);
        }
      } catch {
        if (!cancelled) {
          setSummary({
            total: 0,
            open: 0,
            inProgress: 0,
            resolved: 0,
            connectedAdmins: 0,
            connectedAdminNames: [],
          });
        }
      } finally {
        if (!cancelled) {
          setLoadingSummary(false);
        }
      }
    };

    loadSummary();

    return () => {
      cancelled = true;
    };
  }, [currentUser?.uid]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto flex min-h-[calc(100vh-140px)] w-full max-w-6xl items-center justify-center px-6 py-10">
        <div className="w-full rounded-3xl border border-slate-200 bg-white p-8 shadow-sm md:p-10">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-medium text-blue-600">User Portal</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
              Welcome, {currentUser?.name || currentUser?.email || 'User'}
            </h1>
            <p className="mt-3 text-sm text-slate-500 md:text-base">
              This is your dedicated user page. You can quickly manage support, profile, and notifications from here.
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Connected through support APIs with Admin and Super Admin team members.
            </p>
          </div>

          <div className="mx-auto mt-8 grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={LifeBuoy} label="My Tickets" value={loadingSummary ? '...' : summary.total} tone="blue" />
            <StatCard icon={AlertCircle} label="Open" value={loadingSummary ? '...' : summary.open} tone="orange" />
            <StatCard icon={Clock} label="In Progress" value={loadingSummary ? '...' : summary.inProgress} tone="amber" />
            <StatCard icon={CheckCircle2} label="Resolved" value={loadingSummary ? '...' : summary.resolved} tone="green" />
          </div>

          <div className="mx-auto mt-4 max-w-4xl rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            Admin API link status: connected with {loadingSummary ? '...' : summary.connectedAdmins} admin account(s)
            {!loadingSummary && summary.connectedAdminNames.length > 0 ? ` (${summary.connectedAdminNames.join(', ')})` : ''}.
          </div>

          <div className="mx-auto mt-8 grid max-w-4xl grid-cols-1 gap-4 md:grid-cols-3">
            <QuickLink
              to="/user-support"
              title="My Support"
              description="Create a ticket and chat with support."
              icon={LifeBuoy}
            />
            <QuickLink
              to="/profile"
              title="My Profile"
              description="Update your account and personal details."
              icon={User}
            />
            <QuickLink
              to="/notifications"
              title="Notifications"
              description="Review alerts and recent updates."
              icon={Bell}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon, label, value, tone = 'blue' }) {
  const toneMap = {
    blue: 'border-blue-200 bg-blue-50 text-blue-700',
    orange: 'border-orange-200 bg-orange-50 text-orange-700',
    amber: 'border-amber-200 bg-amber-50 text-amber-700',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  };

  return (
    <div className={`rounded-2xl border p-4 ${toneMap[tone] || toneMap.blue}`}>
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
        {icon ? React.createElement(icon, { className: 'h-4 w-4' }) : null}
        {label}
      </div>
      <div className="mt-2 text-2xl font-bold">{value}</div>
    </div>
  );
}

function QuickLink({ to, title, description, icon }) {
  return (
    <Link
      to={to}
      className="group rounded-2xl border border-slate-200 bg-slate-50 p-5 text-left transition-all hover:-translate-y-0.5 hover:border-blue-300 hover:bg-white"
    >
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-2 text-blue-600 transition-colors group-hover:border-blue-200">
        {icon ? React.createElement(icon, { className: 'h-5 w-5' }) : null}
      </div>
      <h2 className="mt-3 text-base font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
    </Link>
  );
}

export default UserHome;