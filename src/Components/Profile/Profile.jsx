import React, { useState, useEffect, useRef } from 'react';
import { ref, get, update } from 'firebase/database';
import { updatePassword, EmailAuthProvider, reauthenticateWithCredential, updateProfile } from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import { database, auth } from '../../firebase';
import { useAuth } from '../../context/AuthContext';
import {
  User, Mail, Shield, Calendar, Save, X,
  CheckCircle, AlertCircle, Edit2, LogIn, Lock, Eye, EyeOff, ChevronRight
} from 'lucide-react';
import {
  PRESENCE_EMOJI_OPTIONS,
  PRESENCE_STATUS_META,
  resolvePresenceEmoji,
  resolvePresenceStatus,
} from '../../utils/presenceStatus';
import './Profile.css';

function Profile() {
  const {
    currentUser,
    sendCurrentEmailVerificationLink,
    refreshCurrentUserEmailVerification,
  } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarProgress, setAvatarProgress] = useState(0);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [emailVerifyBusyAction, setEmailVerifyBusyAction] = useState('');
  const [emailVerifyMessage, setEmailVerifyMessage] = useState('');
  const [emailVerifyMessageTone, setEmailVerifyMessageTone] = useState('info');
  const avatarInputRef = useRef(null);

  // Change Password state
  const [pwForm, setPwForm] = useState({ current: '', newPw: '', confirm: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const [showPw, setShowPw] = useState({ current: false, newPw: false, confirm: false });

  // Load full profile data from Firebase
  useEffect(() => {
    if (!currentUser?.uid) return;
    const userRef = ref(database, `users/${currentUser.uid}`);
    get(userRef).then((snap) => {
      const data = snap.val() || {};
      setProfile({
        name: data.name || currentUser.name || 'Admin User',
        email: data.email || currentUser.email || '',
        photoUrl: data.photoUrl || currentUser.photoUrl || '',
        presenceStatus: data.presenceStatus || data.presence || currentUser.presenceStatus || '',
        presenceEmoji: data.presenceEmoji || data.emoji || currentUser.presenceEmoji || '',
        role: data.role || currentUser.role || 'Admin',
        status: data.status || 'Active',
        lastLogin: data.lastLogin || 'Unknown',
        created: data.created || 'N/A',
        assignedDevicesCount: data.assignedDevicesCount ?? 0,
        emailVerified: Boolean(currentUser.emailVerified || data.emailVerified),
        loginOtpEnabled: Boolean(data.loginOtpEnabled ?? currentUser.loginOtpEnabled),
        twoFactorEnabled: Boolean(data.twoFactorEnabled ?? currentUser.twoFactorEnabled),
        permissions: data.permissions || currentUser.permissions || {},
      });
      setLoading(false);
    }).catch(() => {
      setProfile({
        name: currentUser.name || 'Admin User',
        email: currentUser.email || '',
        photoUrl: currentUser.photoUrl || '',
        presenceStatus: currentUser.presenceStatus || '',
        presenceEmoji: currentUser.presenceEmoji || '',
        role: currentUser.role || 'Admin',
        status: currentUser.status || 'Active',
        lastLogin: 'Unknown',
        created: 'N/A',
        assignedDevicesCount: 0,
        emailVerified: Boolean(currentUser.emailVerified),
        loginOtpEnabled: Boolean(currentUser.loginOtpEnabled),
        twoFactorEnabled: Boolean(currentUser.twoFactorEnabled),
        permissions: currentUser.permissions || {},
      });
      setLoading(false);
    });
  }, [currentUser]);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [profile?.photoUrl]);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleEditStart = () => {
    setEditName(profile.name);
    setEditing(true);
  };

  const handleSave = async () => {
    if (!editName.trim()) return;
    setSaving(true);
    try {
      await update(ref(database, `users/${currentUser.uid}`), {
        name: editName.trim(),
        _syncOrigin: 'web',
        updatedBy: 'web',
        updatedAt: Math.floor(Date.now() / 1000),
      });
      if (auth.currentUser) {
        await updateProfile(auth.currentUser, { displayName: editName.trim() });
      }
      setProfile(prev => ({ ...prev, name: editName.trim() }));
      setEditing(false);
      showToast('Profile updated successfully!');
    } catch {
      showToast('Failed to save. Try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const triggerAvatarPicker = () => {
    avatarInputRef.current?.click();
  };

  const readFileAsDataUrl = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });
  };

  const loadImage = (src) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image format.'));
    image.src = src;
  });

  const compressImageToDataUrl = async (file) => {
    const original = await readFileAsDataUrl(file);
    const image = await loadImage(original);

    const maxDimension = 320;
    const maxSide = Math.max(image.width, image.height);
    const scale = maxSide > maxDimension ? (maxDimension / maxSide) : 1;

    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Image processing is not supported in this browser.');
    }

    context.drawImage(image, 0, 0, width, height);

    let quality = 0.82;
    let encoded = canvas.toDataURL('image/jpeg', quality);

    // Keep payload compact to avoid bloating RTDB documents.
    while (encoded.length > 350000 && quality > 0.45) {
      quality -= 0.08;
      encoded = canvas.toDataURL('image/jpeg', quality);
    }

    if (encoded.length > 350000) {
      throw new Error('Image is still too large after compression. Choose a smaller one.');
    }

    return encoded;
  };

  const handleAvatarChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file || !currentUser?.uid) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file.', 'error');
      return;
    }

    const maxSizeBytes = 5 * 1024 * 1024;
    if (file.size > maxSizeBytes) {
      showToast('Image size must be 5MB or less.', 'error');
      return;
    }

    setUploadingAvatar(true);
    setAvatarProgress(10);
    try {
      const photoUrl = await compressImageToDataUrl(file);
      setAvatarProgress(70);

      await update(ref(database, `users/${currentUser.uid}`), {
        photoUrl,
        _syncOrigin: 'web',
        updatedBy: 'web',
        updatedAt: Math.floor(Date.now() / 1000),
      });

      setProfile((prev) => ({ ...prev, photoUrl }));
      setAvatarProgress(100);
      showToast('Profile photo updated successfully!');
    } catch (error) {
      showToast(error?.message || 'Failed to upload photo. Please try again.', 'error');
    } finally {
      setUploadingAvatar(false);
      setAvatarProgress(0);
    }
  };

  const handleChangePassword = async () => {
    if (!pwForm.current || !pwForm.newPw || !pwForm.confirm) {
      showToast('Please fill all password fields.', 'error'); return;
    }
    if (pwForm.newPw.length < 6) {
      showToast('New password must be at least 6 characters.', 'error'); return;
    }
    if (pwForm.newPw !== pwForm.confirm) {
      showToast('New passwords do not match.', 'error'); return;
    }
    setPwSaving(true);
    try {
      const user = auth.currentUser;
      const credential = EmailAuthProvider.credential(user.email, pwForm.current);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, pwForm.newPw);
      setPwForm({ current: '', newPw: '', confirm: '' });
      showToast('Password changed successfully! 🔒');
    } catch (err) {
      if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        showToast('Current password is incorrect.', 'error');
      } else {
        showToast(err.message || 'Failed to change password.', 'error');
      }
    } finally {
      setPwSaving(false);
    }
  };

  const roleColor = (role) => {
    if (role === 'Super Admin') return '#7c3aed';
    if (role === 'Admin') return '#2962ff';
    return '#6b7280';
  };

  const statusColor = (status) => {
    if (status === 'Active') return '#10b981';
    if (status === 'Disabled') return '#ef4444';
    return '#f59e0b';
  };

  const initials = (name = '') =>
    name.split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || 'AU';

  const resolvedPresenceEmoji = resolvePresenceEmoji({
    presenceEmoji: profile?.presenceEmoji,
    presenceStatus: profile?.presenceStatus,
    isOnline: currentUser?.isOnline,
    status: profile?.status,
    verificationPending: currentUser?.verificationPending,
  });

  const resolvedPresenceStatus = resolvePresenceStatus({
    presenceStatus: profile?.presenceStatus,
    isOnline: currentUser?.isOnline,
    status: profile?.status,
    verificationPending: currentUser?.verificationPending,
  });

  const permissionEntries = Object.entries(profile?.permissions || {})
    .filter(([, enabled]) => enabled === true)
    .map(([key]) => key);

  const completionChecks = [
    Boolean(profile?.name),
    Boolean(profile?.email),
    Boolean(profile?.photoUrl),
    Boolean(profile?.presenceEmoji),
    Boolean(profile?.emailVerified),
  ];
  const completionPercent = Math.round((completionChecks.filter(Boolean).length / completionChecks.length) * 100);

  const handlePresenceStatusChange = async (nextStatus) => {
    if (!currentUser?.uid) return;

    try {
      await update(ref(database, `users/${currentUser.uid}`), {
        presenceStatus: nextStatus,
        _syncOrigin: 'web',
        updatedBy: 'web',
        updatedAt: Math.floor(Date.now() / 1000),
      });

      setProfile((prev) => ({ ...prev, presenceStatus: nextStatus }));
      showToast('Presence status updated.');
    } catch {
      showToast('Failed to update presence status.', 'error');
    }
  };

  const handlePresenceEmojiChange = async (nextEmoji) => {
    if (!currentUser?.uid) return;

    try {
      await update(ref(database, `users/${currentUser.uid}`), {
        presenceEmoji: nextEmoji,
        _syncOrigin: 'web',
        updatedBy: 'web',
        updatedAt: Math.floor(Date.now() / 1000),
      });

      setProfile((prev) => ({ ...prev, presenceEmoji: nextEmoji }));
      showToast(`Emoji updated ${nextEmoji}`);
    } catch {
      showToast('Failed to update emoji status.', 'error');
    }
  };

  const handleSendProfileVerificationLink = async () => {
    setEmailVerifyBusyAction('send');
    setEmailVerifyMessage('');

    try {
      const result = await sendCurrentEmailVerificationLink();
      if (result?.alreadyVerified) {
        setEmailVerifyMessageTone('info');
        setEmailVerifyMessage('Your email is already verified.');
      } else {
        setEmailVerifyMessageTone('success');
        setEmailVerifyMessage(result?.fallbackUsed
          ? 'Verification link sent using Firebase default domain. Open your inbox, then click Refresh Status.'
          : 'Verification link sent. Open your inbox, then click Refresh Status.');
      }
    } catch (error) {
      setEmailVerifyMessageTone('error');
      setEmailVerifyMessage(error?.message || 'Unable to send verification link right now.');
    } finally {
      setEmailVerifyBusyAction('');
    }
  };

  const handleRefreshProfileVerification = async () => {
    setEmailVerifyBusyAction('refresh');
    setEmailVerifyMessage('');

    try {
      const result = await refreshCurrentUserEmailVerification();

      if (result?.emailVerified) {
        setProfile((prev) => ({
          ...prev,
          emailVerified: true,
          status: result?.activated ? 'Active' : prev?.status,
        }));
        setEmailVerifyMessageTone('success');
        setEmailVerifyMessage(result?.activated
          ? 'Email verified and account activated.'
          : 'Email verification confirmed.');
      } else {
        setProfile((prev) => ({ ...prev, emailVerified: false }));
        setEmailVerifyMessageTone('info');
        setEmailVerifyMessage('Still pending. Please click the link in your email first.');
      }
    } catch (error) {
      setEmailVerifyMessageTone('error');
      setEmailVerifyMessage(error?.message || 'Unable to refresh verification status right now.');
    } finally {
      setEmailVerifyBusyAction('');
    }
  };

  if (loading) {
    return (
      <div className="profile-loading">
        <div className="profile-spinner" />
        <p>Loading profile…</p>
      </div>
    );
  }

  return (
    <div className="profile-page">
      {/* Toast */}
      {toast && (
        <div className={`profile-toast ${toast.type === 'error' ? 'toast-error' : 'toast-success'}`}>
          {toast.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle size={16} />}
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="profile-header">
        <h1 className="profile-heading">Profile Settings</h1>
        <p className="profile-subheading">Manage your account information</p>
      </div>

      {/* Avatar Card */}
      <div className="profile-card profile-avatar-card">
        <div style={{ position: 'relative' }}>
          <div className="profile-avatar-circle" style={{ background: 'linear-gradient(135deg, #2962ff, #1e4dd8)' }}>
            {profile.photoUrl && !avatarLoadError ? (
              <img
                src={profile.photoUrl}
                alt={`${profile.name} avatar`}
                className="profile-avatar-image"
                onError={() => setAvatarLoadError(true)}
              />
            ) : (
              initials(profile.name)
            )}
          </div>
          <div
            title="Emoji status"
            style={{
              position: 'absolute',
              right: -2,
              bottom: -2,
              width: 28,
              height: 28,
              borderRadius: '9999px',
              border: '2px solid #ffffff',
              background: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 14,
            }}
          >
            {resolvedPresenceEmoji}
          </div>
        </div>
        <div className="profile-avatar-info">
          {editing ? (
            <div className="profile-edit-row">
              <input
                className="profile-name-input"
                value={editName}
                onChange={e => setEditName(e.target.value)}
                placeholder="Display name"
                autoFocus
                onKeyDown={e => e.key === 'Enter' && handleSave()}
              />
              <button className="profile-save-btn" onClick={handleSave} disabled={saving}>
                {saving ? <div className="btn-spinner" /> : <Save size={15} />}
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button className="profile-cancel-btn" onClick={() => setEditing(false)}>
                <X size={15} /> Cancel
              </button>
            </div>
          ) : (
            <>
              <div className="profile-name-row">
                <h2 className="profile-name">{profile.name}</h2>
                <button className="profile-edit-icon-btn" onClick={handleEditStart} title="Edit name">
                  <Edit2 size={16} />
                </button>
              </div>

              <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                onClick={handleSendProfileVerificationLink}
                disabled={Boolean(emailVerifyBusyAction) || !currentUser?.email || profile?.emailVerified}
                style={{
                  border: '1px solid #bfdbfe',
                  background: '#eff6ff',
                  color: '#1d4ed8',
                  padding: '8px 12px',
                  borderRadius: 10,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  opacity: (Boolean(emailVerifyBusyAction) || !currentUser?.email || profile?.emailVerified) ? 0.6 : 1,
                }}
              >
                {emailVerifyBusyAction === 'send' ? 'Sending Link...' : 'Send Verification Link'}
              </button>

              <button
                type="button"
                onClick={handleRefreshProfileVerification}
                disabled={Boolean(emailVerifyBusyAction) || !currentUser?.email}
                style={{
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#334155',
                  padding: '8px 12px',
                  borderRadius: 10,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  opacity: (Boolean(emailVerifyBusyAction) || !currentUser?.email) ? 0.6 : 1,
                }}
              >
                {emailVerifyBusyAction === 'refresh' ? 'Refreshing...' : 'Refresh Status'}
              </button>
              </div>

              {emailVerifyMessage && (
                <div
                  style={{
                    marginTop: 10,
                    borderRadius: 10,
                    border: emailVerifyMessageTone === 'error'
                      ? '1px solid #fecaca'
                      : emailVerifyMessageTone === 'success'
                        ? '1px solid #a7f3d0'
                        : '1px solid #bfdbfe',
                    background: emailVerifyMessageTone === 'error'
                      ? '#fef2f2'
                      : emailVerifyMessageTone === 'success'
                        ? '#ecfdf5'
                        : '#eff6ff',
                    color: emailVerifyMessageTone === 'error'
                      ? '#b91c1c'
                      : emailVerifyMessageTone === 'success'
                        ? '#047857'
                        : '#1d4ed8',
                    padding: '10px 12px',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  {emailVerifyMessage}
                </div>
              )}
            </>
          )}
          <span className="profile-role-badge" style={{ background: roleColor(profile.role) + '18', color: roleColor(profile.role) }}>
            {profile.role}
          </span>

          <div style={{ marginTop: 12 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#475569', marginBottom: 6 }}>
              Presence Mode
            </label>
            <div style={{ position: 'relative', marginBottom: 10 }}>
              <select
                value={resolvedPresenceStatus}
                onChange={(event) => handlePresenceStatusChange(event.target.value)}
                style={{
                  width: '100%',
                  height: 42,
                  border: '1px solid #cbd5e1',
                  borderRadius: 10,
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: 14,
                  fontWeight: 600,
                  padding: '0 12px',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                {Object.entries(PRESENCE_STATUS_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.emoji} {meta.label}
                  </option>
                ))}
              </select>
            </div>

            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#475569', marginBottom: 6 }}>
              Emoji Status
            </label>
            <div style={{ position: 'relative' }}>
              <select
                value={resolvedPresenceEmoji}
                onChange={(event) => handlePresenceEmojiChange(event.target.value)}
                style={{
                  width: '100%',
                  height: 42,
                  border: '1px solid #cbd5e1',
                  borderRadius: 10,
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: 14,
                  fontWeight: 600,
                  padding: '0 12px',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                {PRESENCE_EMOJI_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.value} {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="profile-avatar-actions">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="profile-avatar-file-input"
              onChange={handleAvatarChange}
            />
            <button
              className="profile-avatar-upload-btn"
              onClick={triggerAvatarPicker}
              disabled={uploadingAvatar}
            >
                {uploadingAvatar
                  ? `Uploading... ${avatarProgress}%`
                  : (profile.photoUrl ? 'Change Photo' : 'Upload Photo')}
            </button>
          </div>
        </div>
      </div>

      {/* Info Grid */}
      <div className="profile-info-grid">
        <div className="profile-card profile-info-card">
          <div className="profile-info-icon"><Mail size={18} color="#2962ff" /></div>
          <div>
            <p className="profile-info-label">Email Address</p>
            <p className="profile-info-value profile-info-value--email">{profile.email}</p>
          </div>
        </div>

        <div className="profile-card profile-info-card">
          <div className="profile-info-icon"><Shield size={18} color="#7c3aed" /></div>
          <div>
            <p className="profile-info-label">Role</p>
            <p className="profile-info-value">{profile.role}</p>
          </div>
        </div>

        <div className="profile-card profile-info-card">
          <div className="profile-info-icon">
            <span
              style={{
                width: 12, height: 12, borderRadius: '50%',
                background: statusColor(profile.status),
                display: 'inline-block', flexShrink: 0,
              }}
            />
          </div>
          <div>
            <p className="profile-info-label">Account Status</p>
            <p className="profile-info-value" style={{ color: statusColor(profile.status) }}>
              {profile.status}
            </p>
          </div>
        </div>

        <div className="profile-card profile-info-card">
          <div className="profile-info-icon"><LogIn size={18} color="#10b981" /></div>
          <div>
            <p className="profile-info-label">Last Login</p>
            <p className="profile-info-value">{profile.lastLogin}</p>
          </div>
        </div>

        <div className="profile-card profile-info-card">
          <div className="profile-info-icon"><Calendar size={18} color="#f59e0b" /></div>
          <div>
            <p className="profile-info-label">Account Created</p>
            <p className="profile-info-value">{profile.created}</p>
          </div>
        </div>

        <div className="profile-card profile-info-card">
          <div className="profile-info-icon"><User size={18} color="#06b6d4" /></div>
          <div>
            <p className="profile-info-label">Assigned Devices</p>
            <p className="profile-info-value">{profile.assignedDevicesCount}</p>
          </div>
        </div>
      </div>

      <div className="profile-card profile-security-card">
        <div className="profile-security-head">
          <div className="profile-security-title-wrap">
            <Shield size={18} color="#2962ff" />
            <h3>Security Snapshot</h3>
          </div>
          <button className="profile-security-link" onClick={() => navigate('/settings')}>
            Open Security Settings <ChevronRight size={14} />
          </button>
        </div>

        <div className="profile-security-grid">
          <div className="profile-security-item">
            <p>Email Verification</p>
            <strong style={{ color: profile.emailVerified ? '#059669' : '#b45309' }}>
              {profile.emailVerified ? 'Verified' : 'Pending'}
            </strong>
          </div>
          <div className="profile-security-item">
            <p>Login OTP</p>
            <strong style={{ color: profile.loginOtpEnabled ? '#059669' : '#64748b' }}>
              {profile.loginOtpEnabled ? 'Enabled' : 'Disabled'}
            </strong>
          </div>
          <div className="profile-security-item">
            <p>Authenticator 2FA</p>
            <strong style={{ color: profile.twoFactorEnabled ? '#059669' : '#64748b' }}>
              {profile.twoFactorEnabled ? 'Enabled' : 'Disabled'}
            </strong>
          </div>
          <div className="profile-security-item">
            <p>Access Permissions</p>
            <strong>{permissionEntries.length || 'Default Role'}</strong>
          </div>
        </div>

        <div className="profile-permission-row">
          {permissionEntries.length > 0 ? permissionEntries.slice(0, 6).map((permission) => (
            <span key={permission} className="profile-permission-chip">{permission}</span>
          )) : (
            <span className="profile-permission-empty">Using role-based default permissions.</span>
          )}
        </div>
      </div>

      <div className="profile-card profile-completion-card">
        <div className="profile-completion-head">
          <h3>Profile Health</h3>
          <span>{completionPercent}%</span>
        </div>
        <div className="profile-completion-bar">
          <div style={{ width: `${completionPercent}%` }} />
        </div>
        <p>
          Complete name, email, photo, presence, and email verification to improve account trust and visibility.
        </p>
      </div>

      {/* Change Password Card */}
      <div className="profile-card" style={{ marginTop: 24, padding: '28px 32px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          <Lock size={18} color="#2962ff" />
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>Change Password</h3>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {/* Current Password */}
          <div style={{ gridColumn: '1/-1' }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 6 }}>Current Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPw.current ? 'text' : 'password'}
                value={pwForm.current}
                onChange={e => setPwForm(p => ({ ...p, current: e.target.value }))}
                placeholder="Enter current password"
                style={{ width: '100%', padding: '10px 40px 10px 14px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 14, outline: 'none', boxSizing: 'border-box' }}
              />
              <button
                onClick={() => setShowPw(p => ({ ...p, current: !p.current }))}
                style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}
              >
                {showPw.current ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* New Password */}
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 6 }}>New Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPw.newPw ? 'text' : 'password'}
                value={pwForm.newPw}
                onChange={e => setPwForm(p => ({ ...p, newPw: e.target.value }))}
                placeholder="Min. 6 characters"
                style={{ width: '100%', padding: '10px 40px 10px 14px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 14, outline: 'none', boxSizing: 'border-box' }}
              />
              <button
                onClick={() => setShowPw(p => ({ ...p, newPw: !p.newPw }))}
                style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}
              >
                {showPw.newPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* Confirm Password */}
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#475569', marginBottom: 6 }}>Confirm New Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPw.confirm ? 'text' : 'password'}
                value={pwForm.confirm}
                onChange={e => setPwForm(p => ({ ...p, confirm: e.target.value }))}
                placeholder="Repeat new password"
                style={{ width: '100%', padding: '10px 40px 10px 14px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 14, outline: 'none', boxSizing: 'border-box' }}
              />
              <button
                onClick={() => setShowPw(p => ({ ...p, confirm: !p.confirm }))}
                style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}
              >
                {showPw.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
        </div>
    


        <button
          onClick={handleChangePassword}
          disabled={pwSaving}
          style={{
            marginTop: 20, padding: '10px 24px',
            background: pwSaving ? '#93c5fd' : '#2962ff',
            color: '#fff', border: 'none', borderRadius: 8,
            fontSize: 14, fontWeight: 600, cursor: pwSaving ? 'not-allowed' : 'pointer',
            display: 'flex', alignItems: 'center', gap: 8
          }}
        >
          <Lock size={15} />
          {pwSaving ? 'Changing...' : 'Change Password'}
        </button>
      </div>
    </div>
  );
}

export default Profile;
