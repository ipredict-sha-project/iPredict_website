# Firebase Setup Checklist

Use this checklist to complete the remaining Firebase Console configuration steps for production-ready auth and data security.

## 1) Authentication

1. Open Firebase Console -> Authentication -> Sign-in method.
2. Enable `Email/Password` provider.
3. Go to Authentication -> Settings -> Authorized domains.
4. Add your dev and prod domains (for example: `localhost`, your deployed domain).

## 2) Create Initial Super Admin

1. Create first user in Authentication -> Users (email + password).
2. Copy that user `uid`.
3. In Realtime Database, create path `users/<uid>` with:

```json
{
  "name": "System Admin",
  "email": "admin@example.com",
  "role": "Super Admin",
  "status": "Active",
  "initials": "SA",
  "color": "bg-blue-600",
  "created": "Mar 29, 2026",
  "createdAt": 1770000000,
  "lastLogin": "Never",
  "assignedDevicesCount": 0
}
```

## 3) Realtime Database Rules

1. Open Realtime Database -> Rules.
2. Paste contents of `firebase.database.rules.json`.
3. Publish rules.

## 4) Environment Variables

1. Copy `.env.example` to `.env` if needed.
2. Fill all `VITE_FIREBASE_*` values.
3. (Optional) set `VITE_SUPER_ADMIN_EMAILS` as comma-separated fallback list.

Example:

```env
VITE_SUPER_ADMIN_EMAILS=admin@example.com,owner@example.com
```

## 5) Verify App Flow

1. Run `npm run dev`.
2. Sign in with Super Admin user.
3. Confirm `/users` and `/settings` are accessible.
4. Confirm non-admin users are redirected from protected admin routes.

## 6) Production Hardening (recommended)

1. Move admin creation to Cloud Functions (do not rely only on client checks).
2. Add audit logging for role changes.
3. Rotate API keys if any key was exposed publicly before.

## 7) Enable Real Authenticator App 2FA (TOTP)

To use Microsoft Authenticator / Google Authenticator / Authy in this app, project-level MFA must be enabled in Firebase + Google Cloud.

1. Upgrade billing plan to `Blaze` if still on free Spark (required for Identity Platform features).
2. Open Google Cloud Console for the same Firebase project.
3. Go to `Identity Platform` and enable it for this project.
4. Open Firebase Console -> Authentication -> Sign-in method.
5. In `Multi-factor authentication`, enable `Authenticator app (TOTP)`.
6. Keep `Email/Password` sign-in enabled (first factor still required).
7. In Authentication -> Settings -> Authorized domains, ensure your active domain is listed (`localhost` for dev).

After these steps, use Settings in the app:

1. Open `Settings` -> `Authenticator App (TOTP)`.
2. Click `Start Authenticator Setup`.
3. Scan QR in Microsoft Authenticator (or any TOTP app) or enter secret manually.
4. Enter 6-digit code and click `Verify And Enable`.

If you still get `auth/operation-not-allowed`, it means TOTP is still disabled on the Firebase project (or changes have not propagated yet).
