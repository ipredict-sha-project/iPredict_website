# iPredict Admin Platform

React + Vite dashboard for industrial monitoring, security operations, support workflows, and scheduled reporting.

## Core Features

- Real-time monitoring for devices, sensors, alerts, activities, and incidents from Firebase RTDB.
- Role-aware access control for User, Admin, and Super Admin flows.
- Authentication with OTP and optional advanced MFA enrollment flows.
- Support ticketing + chat for user portal and admin support desk.
- Incident and maintenance lifecycle management.
- Reports export (CSV/PDF) with email delivery and report schedules.
- Security/audit views for account and operational events.
- Settings module for system behavior, alert escalation, and security policy controls.

## Tech Stack

- React 19 + Vite
- Firebase Authentication + Realtime Database + Firestore sync bridges
- Tailwind CSS
- EmailJS for email workflows
- jsPDF + html2canvas for visual/report exports

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Configure environment variables in `.env` (based on `.env.example`) for Firebase and EmailJS.

3. Run development server:

```bash
npm run dev
```

4. Build production bundle:

```bash
npm run build
```

5. Run lint checks:

```bash
npm run lint
```

## Important Routes

- `/` Admin sign in
- `/user-login` User portal sign in
- `/dashboard` System dashboard
- `/alerts` Alerts management
- `/reports` Reports and schedules
- `/security` Security operations and policies
- `/settings` System settings and MFA controls
- `/support` Admin support desk
- `/user-support` User support desk

## Project Notes

- Report schedules can be executed manually and now auto-run when due (`nextRunAt`) while the dashboard app is active.
- Browser notification behavior is governed by settings flags and browser permission state.
- Security controls in the Security screen can persist policy values to `settings/system`.
- Notification read state is now synced per user in RTDB (`notification_reads/{uid}`), so `Mark all as read` and unread counters stay consistent across sessions/devices.
- Security logs now support inline search and CSV export directly from the Security screen.
