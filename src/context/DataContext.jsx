/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import PropTypes from 'prop-types';
import { createUserWithEmailAndPassword, sendEmailVerification, signOut } from 'firebase/auth';
import { onValue, push, ref, remove, set, update, query as databaseQuery, orderByChild, equalTo } from 'firebase/database';
import { collection, doc, getDocs, onSnapshot, Timestamp, writeBatch, query as firestoreQuery, orderBy } from 'firebase/firestore';
import { database, firestore, secondaryAuth } from '../firebase';
import { useAuth } from './AuthContext';
import {
    sendAdminInviteEmail,
    hasAdminInviteEmailConfig,
    sendReportScheduleEmail,
    hasReportEmailConfig,
    getReportEmailConfigIssue,
} from '../utils/emailService';

const DataContext = createContext();

export const useData = () => {
    return useContext(DataContext);
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

const toInitials = (name = '') => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'AD';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

const toRelativeTime = (unixSeconds) => {
    if (!unixSeconds) return 'Unknown';
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - Number(unixSeconds));
    if (diff < 60) return `${diff} sec ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
    return `${Math.floor(diff / 86400)} days ago`;
};

const DEVICE_OFFLINE_AFTER_SECONDS = Number(
    import.meta.env.VITE_DEVICE_OFFLINE_AFTER_SECONDS || 300,
);
const ALERT_DEDUP_COOLDOWN_SECONDS = Number(import.meta.env.VITE_ALERT_DEDUP_COOLDOWN_SECONDS || 120);
const COMMAND_TIMEOUT_SECONDS = Number(import.meta.env.VITE_COMMAND_TIMEOUT_SECONDS || 180);

const DEFAULT_ROLE_PERMISSIONS = {
    'Super Admin': ['*'],
    Admin: [
        'users.manage',
        'devices.manage',
        'sensors.manage',
        'alerts.manage',
        'support.manage',
        'support.create',
        'incidents.manage',
        'maintenance.manage',
        'reports.manage',
        'commands.manage',
    ],
    User: ['support.create'],
};

const DEFAULT_SECURITY_POLICY = {
    allowUserDeletion: true,
    allowAdminCreation: true,
    allowDeviceCommands: true,
};

const INCIDENT_PLAYBOOKS = {
    connectivity: {
        id: 'connectivity',
        title: 'Connectivity Recovery',
        steps: [
            'Validate network reachability to the device.',
            'Check power and local gateway status.',
            'Run remote reboot command and verify heartbeat.',
            'Escalate to on-site technician if still offline after 10 minutes.',
        ],
    },
    thermal: {
        id: 'thermal',
        title: 'Thermal Incident Response',
        steps: [
            'Confirm sensor calibration and reading quality.',
            'Inspect fan and cooling actuator status.',
            'Reduce machine load and monitor trend for 15 minutes.',
            'Escalate to maintenance if temperature stays above critical threshold.',
        ],
    },
    security: {
        id: 'security',
        title: 'Security Incident Containment',
        steps: [
            'Isolate affected user/device credentials.',
            'Review recent auth and permission changes in audit logs.',
            'Rotate keys/passwords and re-verify MFA settings.',
            'Document root cause and preventive controls in postmortem notes.',
        ],
    },
    generic: {
        id: 'generic',
        title: 'General Incident Playbook',
        steps: [
            'Validate impact scope and affected components.',
            'Assign owner and define immediate mitigation.',
            'Track updates every 15 minutes until stabilization.',
            'Close with verification evidence and summary note.',
        ],
    },
};

const normalizeRole = (role) => String(role || '').trim();
const isAdminRole = (role) => ['Admin', 'Super Admin'].includes(normalizeRole(role));

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const parseUnixSeconds = (value) => {
    if (value === null || value === undefined || value === '') return null;

    if (typeof value === 'number') {
        return value > 1e12 ? Math.floor(value / 1000) : value;
    }

    const asString = String(value);
    if (/^\d+$/.test(asString)) {
        const numericValue = Number(asString);
        return numericValue > 1e12 ? Math.floor(numericValue / 1000) : numericValue;
    }

    return null;
};

const normalizeDeviceStatus = (status, lastSeen) => {
    const normalizedStatus = String(status || '').trim().toLowerCase();
    const lastSeenSeconds = parseUnixSeconds(lastSeen);

    const isFreshHeartbeat = () => {
        if (lastSeenSeconds === null) return null;
        const ageInSeconds = Math.max(0, Math.floor(Date.now() / 1000) - lastSeenSeconds);
        return ageInSeconds <= DEVICE_OFFLINE_AFTER_SECONDS;
    };

    if (['online', 'active', 'up', 'connected', 'normal'].includes(normalizedStatus)) {
        const heartbeatOnline = isFreshHeartbeat();
        if (heartbeatOnline === null) return 'Online';
        return heartbeatOnline ? 'Online' : 'Offline';
    }

    if (['offline', 'down', 'disconnected', 'inactive', 'disabled'].includes(normalizedStatus)) {
        return 'Offline';
    }

    const heartbeatOnline = isFreshHeartbeat();
    if (heartbeatOnline === true) return 'Online';

    return 'Offline';
};

const toFirestoreTimestamp = (value) => {
    const seconds = parseUnixSeconds(value);

    if (seconds === null) {
        return Timestamp.now();
    }

    return Timestamp.fromDate(new Date(seconds * 1000));
};

const parseReadingValue = (reading) => {
    if (typeof reading === 'number') return reading;
    const match = (/-?\d+(?:\.\d+)?/).exec(String(reading ?? ''));
    return match ? Number(match[0]) : 0;
};

const formatSensorReading = (value, unit) => {
    const normalizedUnit = String(unit || '').trim();
    if (!normalizedUnit) return String(value ?? '--');
    if (normalizedUnit.startsWith('°') || normalizedUnit.startsWith('%')) {
        return `${value}${normalizedUnit}`;
    }
    return `${value} ${normalizedUnit}`;
};

const toTimestampSeconds = (value) => {
    if (value instanceof Timestamp) return value.seconds;
    return parseUnixSeconds(value);
};

const computeNextRunAtSeconds = (frequency = 'Weekly', fromSeconds = Math.floor(Date.now() / 1000)) => {
    const now = new Date(fromSeconds * 1000);

    if (String(frequency).toLowerCase() === 'daily') {
        now.setDate(now.getDate() + 1);
    } else if (String(frequency).toLowerCase() === 'monthly') {
        now.setMonth(now.getMonth() + 1);
    } else {
        now.setDate(now.getDate() + 7);
    }

    return Math.floor(now.getTime() / 1000);
};

const normalizeRecipients = (value) => {
    if (Array.isArray(value)) {
        return value
            .map((entry) => String(entry || '').trim())
            .filter(Boolean);
    }

    return String(value || '')
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean);
};

const toMillisFromUnix = (value) => {
    if (!value) return 0;
    const numeric = Number(value);
    if (Number.isNaN(numeric)) return 0;
    return numeric > 1e12 ? numeric : numeric * 1000;
};

const encodeNotificationKeyPart = (value) => {
    const normalized = String(value || '').trim();
    if (!normalized) return '';
    return encodeURIComponent(normalized).replaceAll('.', '%2E');
};

const buildNotificationReadKey = (type, id) => {
    const typePart = encodeNotificationKeyPart(type || 'item');
    const idPart = encodeNotificationKeyPart(id);
    if (!idPart) return '';
    return `${typePart}__${idPart}`;
};

const formatReportDateTime = (value) => {
    const ms = toMillisFromUnix(value);
    return ms ? new Date(ms).toLocaleString() : 'Unknown';
};

const buildReportRowsForEmail = ({ alerts = [], supportTickets = [], activities = [] }) => {
    const rows = [
        ...alerts.map((item) => ({
            id: item.id || item.firebaseKey,
            triggeredAt: item.triggeredAt || item.createdAt,
            sortTime: toMillisFromUnix(item.createdAt || item.triggeredAt),
            eventType: `System Alert - ${item.severity || 'Info'}`,
            source: item.deviceName || item.device || 'System',
            status: item.status || 'Active',
        })),
        ...supportTickets.map((item) => ({
            id: item.id,
            triggeredAt: item.createdAt,
            sortTime: toMillisFromUnix(item.createdAt),
            eventType: `Support Ticket - ${item.priority || 'Info'}`,
            source: item.requesterName || 'Support Queue',
            status: item.status || 'Open',
        })),
        ...activities.map((item) => ({
            id: item.id,
            triggeredAt: item.timestamp,
            sortTime: toMillisFromUnix(item.timestamp),
            eventType: `Activity - ${item.type || 'System'}`,
            source: item.user || 'System',
            status: String(item.status || 'success').toLowerCase() === 'failed' ? 'Failed' : 'Success',
        })),
    ].sort((a, b) => (b.sortTime || 0) - (a.sortTime || 0));

    return rows.map((row) => ({
        ...row,
        dateTime: formatReportDateTime(row.triggeredAt),
    }));
};

const buildReportPdfDataUri = async (rows = [], generatedAtLabel = '') => {
    const { default: jsPDF } = await import('jspdf');
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

    doc.setFontSize(16);
    doc.text('iPredict System Report', 40, 40);

    doc.setFontSize(10);
    doc.text(`Generated: ${generatedAtLabel || new Date().toLocaleString()}`, 40, 60);

    const startY = 90;
    const lineHeight = 18;

    doc.setFontSize(11);
    doc.text('ID', 40, startY);
    doc.text('Date/Time', 170, startY);
    doc.text('Event Type', 330, startY);
    doc.text('Source', 520, startY);
    doc.text('Status', 680, startY);

    let y = startY + 20;
    rows.slice(0, 25).forEach((item) => {
        doc.text(String(item.id || ''), 40, y);
        doc.text(String(item.dateTime || '').slice(0, 24), 170, y);
        doc.text(String(item.eventType || '').slice(0, 28), 330, y);
        doc.text(String(item.source || '').slice(0, 24), 520, y);
        doc.text(String(item.status || ''), 680, y);
        y += lineHeight;
    });

    if (rows.length > 25) {
        doc.setFontSize(9);
        doc.text(`+ ${rows.length - 25} more records available in dashboard export.`, 40, y + 10);
    }

    return doc.output('datauristring');
};

const toDeviceOnlineStatus = (status) => {
    const normalized = String(status || '').toLowerCase();
    if (normalized === 'offline') return 'Offline';
    return 'Online';
};

const toSensorDisplayStatus = (status) => {
    const normalized = String(status || '').toLowerCase();
    if (normalized === 'warning' || normalized === 'critical') return 'Warning';
    if (normalized === 'offline') return 'Offline';
    return 'Active';
};

const normalizeDeviceConfig = (data = {}) => ({
    name: String(data.name || ''),
    location: String(data.location || 'Unknown'),
    samplingRate: String(data.samplingRate || ''),
    autoReconnect: Boolean(data.autoReconnect ?? true),
    dataLogging: Boolean(data.dataLogging ?? true),
    powerSaving: Boolean(data.powerSaving ?? false),
    enableNotifications: Boolean(data.enableNotifications ?? true),
    emailAlerts: Boolean(data.emailAlerts ?? true),
    pushNotifications: Boolean(data.pushNotifications ?? true),
    criticalOnly: Boolean(data.criticalOnly ?? false),
    tempMin: data.tempMin ?? null,
    tempMax: data.tempMax ?? null,
    humidityMin: data.humidityMin ?? null,
    humidityMax: data.humidityMax ?? null,
    iaq: data.iaq ?? null,
    soundLevel: data.soundLevel ?? null,
    vibrationLevel: data.vibrationLevel ?? null,
    soundAlert: Boolean(data.soundAlert ?? true),
    vibrationAlert: Boolean(data.vibrationAlert ?? true),
    thresholdTemperatureWarning: data.thresholdTemperatureWarning ?? null,
    thresholdTemperatureCritical: data.thresholdTemperatureCritical ?? null,
    thresholdHumidityWarning: data.thresholdHumidityWarning ?? null,
    thresholdHumidityCritical: data.thresholdHumidityCritical ?? null,
    thresholdAirWarning: data.thresholdAirWarning ?? null,
    thresholdAirCritical: data.thresholdAirCritical ?? null,
    thresholdSoundWarning: data.thresholdSoundWarning ?? null,
    thresholdSoundCritical: data.thresholdSoundCritical ?? null,
    thresholdVibrationWarning: data.thresholdVibrationWarning ?? null,
    thresholdVibrationCritical: data.thresholdVibrationCritical ?? null,
    updatedBy: data.updatedBy || data._syncOrigin || 'mobile',
    updatedAt: toTimestampSeconds(data.updatedAt || data.time || data.lastUpdate),
});

const getAlertMobileStatus = (alert) => {
    const status = String(alert?.status || '').toLowerCase();
    if (status === 'resolved') return 'resolved';

    const severity = String(alert?.severity || '').toLowerCase();
    if (severity === 'critical') return 'critical';
    if (severity === 'warning') return 'warning';
    return 'info';
};

const getSensorThresholds = (type) => {
    const normalized = String(type || '').toLowerCase();

    if (normalized.includes('temp')) return { warning: 35, critical: 45, unit: '°C' };
    if (normalized.includes('humid')) return { warning: 70, critical: 85, unit: '%' };
    if (normalized.includes('air')) return { warning: 5, critical: 2, unit: 'kΩ' };
    if (normalized.includes('sound')) return { warning: 70, critical: 90, unit: 'dB' };
    if (normalized.includes('vibration')) return { warning: 1.5, critical: 3, unit: 'g' };

    return { warning: 0, critical: 0, unit: '' };
};

const buildFirestoreDeviceDoc = (device) => ({
    deviceId: device.id,
    name: device.name,
    location: device.location || 'Unknown',
    lastSeen: toFirestoreTimestamp(device.lastSeenRaw || device.lastSeen),
    status: String(device.status || 'Offline').toLowerCase() === 'online' ? 'normal' : String(device.status || 'offline').toLowerCase(),
    _syncOrigin: 'web',
    updatedBy: 'web',
});

const buildFirestoreSensorDocs = (rawSensors = {}) => {
    if (Array.isArray(rawSensors)) {
        return rawSensors.map((sensor) => {
            const thresholds = getSensorThresholds(sensor?.type);

            return {
                id: sensor.id,
                data: {
                    deviceId: String(sensor?.device || sensor?.deviceId || 'N/A'),
                    name: String(sensor?.name || sensor?.deviceName || sensor?.type || sensor?.id),
                    type: String(sensor?.type || 'Unknown'),
                    location: String(sensor?.location || 'N/A'),
                    value: Number(sensor?.rawValue ?? parseReadingValue(sensor?.reading)),
                    unit: String(sensor?.rawUnit || thresholds.unit),
                    status: String(sensor?.rawStatus || sensor?.status || 'normal').toLowerCase() === 'active'
                        ? 'normal'
                        : String(sensor?.rawStatus || sensor?.status || 'normal').toLowerCase(),
                    lastUpdate: toFirestoreTimestamp(sensor?.rawTimestamp || sensor?.updated),
                    thresholdWarning: Number(sensor?.rawThresholdWarning ?? thresholds.warning),
                    thresholdCritical: Number(sensor?.rawThresholdCritical ?? thresholds.critical),
                    _syncOrigin: 'web',
                    updatedBy: 'web',
                },
            };
        });
    }

    const entries = Object.entries(rawSensors || {});

    if (entries.length === 0) return [];

    if (
        typeof rawSensors === 'object' &&
        ('temperature' in rawSensors || 'humidity' in rawSensors || 'sound' in rawSensors || 'vibration' in rawSensors)
    ) {
        const timestamp = rawSensors.timestamp || Math.floor(Date.now() / 1000);
        const deviceId = rawSensors.deviceId || 'DEV-001';

        const getStatus = (val, warn, crit) => {
            if (val > crit) return 'critical';
            if (val > warn) return 'warning';
            return 'normal';
        };

        return [
            {
                id: 'SENS-TEMP',
                data: {
                    deviceId,
                    name: 'Temperature Sensor',
                    type: 'temperature',
                    location: rawSensors.location || 'Main Line',
                    value: Number(rawSensors.temperature ?? 0),
                    unit: '°C',
                    status: getStatus(Number(rawSensors.temperature ?? 0), 35, 45),
                    lastUpdate: toFirestoreTimestamp(timestamp),
                    thresholdWarning: 35,
                    thresholdCritical: 45,
                    _syncOrigin: 'web',
                    updatedBy: 'web',
                },
            },
            {
                id: 'SENS-HUM',
                data: {
                    deviceId,
                    name: 'Humidity Sensor',
                    type: 'humidity',
                    location: rawSensors.location || 'Main Line',
                    value: Number(rawSensors.humidity ?? 0),
                    unit: '%',
                    status: getStatus(Number(rawSensors.humidity ?? 0), 70, 85),
                    lastUpdate: toFirestoreTimestamp(timestamp),
                    thresholdWarning: 70,
                    thresholdCritical: 85,
                    _syncOrigin: 'web',
                    updatedBy: 'web',
                },
            },
            {
                id: 'SENS-SOUND',
                data: {
                    deviceId,
                    name: 'Sound Sensor',
                    type: 'sound',
                    location: rawSensors.location || 'Main Line',
                    value: Number(rawSensors.sound ?? 0),
                    unit: 'dB',
                    status: getStatus(Number(rawSensors.sound ?? 0), 70, 90),
                    lastUpdate: toFirestoreTimestamp(timestamp),
                    thresholdWarning: 70,
                    thresholdCritical: 90,
                    _syncOrigin: 'web',
                    updatedBy: 'web',
                },
            },
            {
                id: 'SENS-VIB',
                data: {
                    deviceId,
                    name: 'Vibration Sensor',
                    type: 'vibration',
                    location: rawSensors.location || 'Main Line',
                    value: Number(rawSensors.vibration ?? 0),
                    unit: 'g',
                    status: getStatus(Number(rawSensors.vibration ?? 0), 1.5, 3),
                    lastUpdate: toFirestoreTimestamp(timestamp),
                    thresholdWarning: 1.5,
                    thresholdCritical: 3,
                    _syncOrigin: 'web',
                    updatedBy: 'web',
                },
            },
        ];
    }

    return Object.entries(rawSensors).map(([id, sensor]) => {
        const thresholds = getSensorThresholds(sensor?.type);
        return {
            id,
            data: {
                deviceId: String(sensor?.device || sensor?.deviceId || 'N/A'),
                name: String(sensor?.name || sensor?.deviceName || sensor?.type || id),
                type: String(sensor?.type || 'Unknown'),
                location: String(sensor?.location || 'N/A'),
                value: parseReadingValue(sensor?.value ?? sensor?.reading),
                unit: String(sensor?.unit || thresholds.unit),
                status: String(sensor?.status || 'normal').toLowerCase(),
                lastUpdate: toFirestoreTimestamp(sensor?.lastUpdate || sensor?.updated || sensor?.timestamp),
                thresholdWarning: Number(sensor?.thresholdWarning ?? thresholds.warning),
                thresholdCritical: Number(sensor?.thresholdCritical ?? thresholds.critical),
                _syncOrigin: 'web',
                updatedBy: 'web',
            },
        };
    });
};

const buildFirestoreAlertDoc = (alert) => ({
    deviceId: alert.deviceId || alert.device || 'N/A',
    sensorId: alert.sensorId || 'N/A',
    sensorName: alert.sensorType || alert.deviceName || alert.device || 'Unknown Sensor',
    location: alert.location || 'N/A',
    title: alert.triggerReason || alert.message || 'System notification',
    description: alert.message || alert.triggerReason || 'System notification',
    currentValue: parseReadingValue(alert.currentReading),
    threshold: parseReadingValue(alert.thresholdLimit),
    unit: String(alert.unit || ''),
    status: getAlertMobileStatus(alert),
    time: toFirestoreTimestamp(alert.createdAt || alert.triggeredAt),
    resolvedBy: alert.status === 'Resolved' ? 'Web Admin' : null,
    _syncOrigin: 'web',
    updatedBy: 'web',
});

const buildFirestoreUserDoc = (user) => ({
    name: String(user?.name || 'Unknown User'),
    email: String(user?.email || ''),
    photoUrl: String(user?.photoUrl || user?.photoURL || user?.avatarUrl || user?.avatar || user?.imageUrl || ''),
    presenceStatus: String(user?.presenceStatus || user?.presence || ''),
    presenceEmoji: String(user?.presenceEmoji || user?.emoji || ''),
    role: String(user?.role || 'Admin'),
    status: String(user?.status || 'Active'),
    initials: String(user?.initials || toInitials(user?.name || '')),
    color: String(user?.color || 'bg-blue-600'),
    assignedDevicesCount: Number(user?.assignedDevicesCount || 0),
    lastLogin: String(user?.lastLogin || 'Never'),
    created: String(user?.created || 'N/A'),
    createdAt: toFirestoreTimestamp(user?.createdAt || Math.floor(Date.now() / 1000)),
    updatedAt: toFirestoreTimestamp(user?.updatedAt || user?.createdAt || Math.floor(Date.now() / 1000)),
    provider: String(user?.provider || 'web'),
    _syncOrigin: 'web',
    updatedBy: 'web',
});

const syncSubcollection = async (userId, subcollectionName, items) => {
    if (!userId || !firestore) return;

    try {
        const target = collection(firestore, 'users', userId, subcollectionName);
        const existing = await getDocs(target);
        const nextIds = new Set(items.map((item) => item.id));
        const batch = writeBatch(firestore);

        existing.docs.forEach((document) => {
            if (!nextIds.has(document.id)) {
                batch.delete(document.ref);
            }
        });

        items.forEach((item) => {
            batch.set(doc(target, item.id), item.data, { merge: true });
        });

        if (!existing.empty || items.length > 0) {
            await batch.commit();
        }
    } catch {
        // Firestore sync skipped — non-critical, RTDB remains source of truth
    }
};

const syncCollectionDocs = async (collectionRef, items) => {
    if (!firestore || !collectionRef) return;

    try {
        const batch = writeBatch(firestore);

        items.forEach((item) => {
            batch.set(doc(collectionRef, item.id), item.data, { merge: true });
        });

        if (items.length > 0) {
            await batch.commit();
        }
    } catch (error) {
        console.warn('Firestore sync skipped for users:', error);
    }
};

const normalizeLastSeen = (value) => {
    if (value === null || value === undefined || value === '') return 'Unknown';

    if (typeof value === 'number') {
        const seconds = value > 1e12 ? Math.floor(value / 1000) : value;
        return toRelativeTime(seconds);
    }

    const asString = String(value);
    if (/^\d+$/.test(asString)) {
        const numericValue = Number(asString);
        const seconds = numericValue > 1e12 ? Math.floor(numericValue / 1000) : numericValue;
        return toRelativeTime(seconds);
    }

    return asString;
};

const normalizeAssignedTo = (assignedTo) => {
    if (!assignedTo) return null;

    if (typeof assignedTo === 'string') {
        return {
            id: assignedTo,
            name: assignedTo,
            initials: toInitials(assignedTo),
            color: 'bg-blue-600',
        };
    }

    const name = assignedTo?.name || assignedTo?.email || assignedTo?.id || 'Unknown User';

    return {
        id: assignedTo?.id || assignedTo?.uid || name,
        name,
        initials: assignedTo?.initials || toInitials(name),
        color: assignedTo?.color || 'bg-blue-600',
    };
};

// ─── Normalize Functions — return [] when Firebase node is empty ──────────────

const normalizeUsers = (rawUsers = {}) => {
    if (!rawUsers || Object.keys(rawUsers).length === 0) return [];

    return Object.entries(rawUsers).map(([id, user]) => ({
        id,
        name: user?.name || 'Unknown User',
        email: user?.email || '',
        photoUrl: user?.photoUrl || user?.photoURL || user?.avatarUrl || user?.avatar || user?.imageUrl || '',
        presenceStatus: user?.presenceStatus || user?.presence || '',
        presenceEmoji: user?.presenceEmoji || user?.emoji || '',
        role: user?.role || 'Admin',
        initials: user?.initials || toInitials(user?.name || ''),
        color: user?.color || 'bg-blue-600',
        assignedDevicesCount: Number(user?.assignedDevicesCount || 0),
        status: user?.status || 'Active',
        isOnline: Boolean(user?.isOnline),
        lastActive: user?.lastActive || 0,
        disabledReason: user?.disabledReason || '',
        verificationPending: Boolean(user?.verificationPending),
        emailVerified: Boolean(user?.emailVerified),
        emailVerificationSent: Boolean(user?.emailVerificationSent),
        loginOtpEnabled: Boolean(user?.loginOtpEnabled),
        lastLogin: user?.lastLogin || 'Never',
        created: user?.created || 'N/A',
        createdAt: user?.createdAt || 0,
        provider: user?.provider || 'web',
        updatedAt: user?.updatedAt || 0,
        syncOrigin: user?._syncOrigin || user?.updatedBy || null,
    }));
};

const normalizeDevices = (rawDevices = {}) => {
    if (!rawDevices || Object.keys(rawDevices).length === 0) return [];

    return Object.entries(rawDevices).map(([id, device]) => {
        const lastSeenCandidate = device?.lastSeen ?? device?.updatedAt ?? device?.timestamp ?? device?.createdAt ?? null;

        return {
            id,
            deviceId: String(device?.deviceId || device?.id || id),
            name: String(device?.name || id),
            type: String(device?.type || 'Sensor Device'),
            status: normalizeDeviceStatus(device?.status, lastSeenCandidate),
            ip: String(device?.ip || device?.ipAddress || ''),
            firmware: String(device?.firmware || device?.firmwareVersion || ''),
            mapX: Number.isFinite(Number(device?.mapX)) ? Number(device.mapX) : null,
            mapY: Number.isFinite(Number(device?.mapY)) ? Number(device.mapY) : null,
            assignedTo: normalizeAssignedTo(device?.assignedTo),
            lastSeen: normalizeLastSeen(lastSeenCandidate),
            lastSeenRaw: lastSeenCandidate,
            location: String(device?.location || 'Unknown'),
            syncOrigin: device?._syncOrigin || device?.updatedBy || null,
        };
    });
};

const normalizeSensors = (rawSensors = {}) => {
    if (!rawSensors || Object.keys(rawSensors).length === 0) return [];

    // Dashboard-style: single object with temperature/humidity/sound/vibration
    if (
        typeof rawSensors === 'object' &&
        ('temperature' in rawSensors || 'humidity' in rawSensors ||
         'sound' in rawSensors || 'vibration' in rawSensors)
    ) {
        const updated = toRelativeTime(rawSensors.timestamp);
        return [
            { id: 'SENS-TEMP', type: 'Temperature', device: 'DEV-001', deviceName: 'Main Sensor Hub', status: 'Active', reading: `${rawSensors.temperature ?? '--'}°C`, updated, location: 'Main Line', rawValue: rawSensors.temperature ?? 0, rawUnit: '°C', rawTimestamp: rawSensors.timestamp, rawStatus: 'normal' },
            { id: 'SENS-HUM', type: 'Humidity', device: 'DEV-001', deviceName: 'Main Sensor Hub', status: 'Active', reading: `${rawSensors.humidity ?? '--'}%`, updated, location: 'Main Line', rawValue: rawSensors.humidity ?? 0, rawUnit: '%', rawTimestamp: rawSensors.timestamp, rawStatus: 'normal' },
            { id: 'SENS-SOUND', type: 'Sound', device: 'DEV-001', deviceName: 'Main Sensor Hub', status: 'Active', reading: `${rawSensors.sound ?? '--'} dB`, updated, location: 'Main Line', rawValue: rawSensors.sound ?? 0, rawUnit: 'dB', rawTimestamp: rawSensors.timestamp, rawStatus: 'normal' },
            { id: 'SENS-VIB', type: 'Vibration', device: 'DEV-001', deviceName: 'Main Sensor Hub', status: 'Active', reading: `${rawSensors.vibration ?? '--'} m/s²`, updated, location: 'Main Line', rawValue: rawSensors.vibration ?? 0, rawUnit: 'g', rawTimestamp: rawSensors.timestamp, rawStatus: 'normal' },
        ];
    }

    return Object.entries(rawSensors).map(([id, sensor]) => ({
        id,
        type: sensor?.type || 'Unknown',
        device: sensor?.device || sensor?.deviceId || 'N/A',
        deviceName: sensor?.deviceName || 'Unknown Device',
        status: sensor?.status || 'Offline',
        reading: sensor?.reading || (sensor?.value === undefined ? '--' : formatSensorReading(sensor?.value, sensor?.unit)),
        updated: sensor?.updated || toRelativeTime(sensor?.lastUpdate || sensor?.timestamp),
        location: sensor?.location || 'N/A',
        rawValue: sensor?.value ?? parseReadingValue(sensor?.reading),
        rawUnit: sensor?.unit || '',
        rawTimestamp: sensor?.lastUpdate || sensor?.updated || sensor?.timestamp || null,
        rawStatus: sensor?.status || 'normal',
        rawThresholdWarning: sensor?.thresholdWarning ?? 0,
        rawThresholdCritical: sensor?.thresholdCritical ?? 0,
        syncOrigin: sensor?._syncOrigin || sensor?.updatedBy || null,
    }));
};

const normalizeAlerts = (rawAlerts = {}) => {
    if (!rawAlerts || Object.keys(rawAlerts).length === 0) return [];

    return Object.entries(rawAlerts)
        .map(([firebaseKey, alert]) => ({
            firebaseKey,
            id: alert?.id || firebaseKey,
            severity: alert?.severity || 'Info',
            deviceId: alert?.deviceId || alert?.device || 'N/A',
            deviceName: alert?.deviceName || alert?.device || 'Unknown Device',
            sensorId: alert?.sensorId || 'N/A',
            sensorType: alert?.sensorType || 'N/A',
            triggerReason: alert?.triggerReason || alert?.message || 'System notification',
            triggeredAt: alert?.triggeredAt || toRelativeTime(alert?.createdAt),
            status: alert?.status || 'New',
            createdAt: alert?.createdAt || 0,
            location: alert?.location || 'N/A',
            currentReading: alert?.currentReading || '',
            thresholdLimit: alert?.thresholdLimit || '',
            rootCause: alert?.rootCause || '',
            recommendedActions: Array.isArray(alert?.recommendedActions) ? alert.recommendedActions : [],
            impact: alert?.impact || null,
            timeline: Array.isArray(alert?.timeline) ? alert.timeline : [],
            message: alert?.message || '',
            syncOrigin: alert?._syncOrigin || alert?.updatedBy || null,
        }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
};

const normalizeSupportTickets = (rawTickets = {}) => {
    if (!rawTickets || Object.keys(rawTickets).length === 0) return [];

    return Object.entries(rawTickets)
        .map(([firebaseKey, ticket]) => ({
            firebaseKey,
            id: ticket?.id || firebaseKey,
            subject: ticket?.subject || 'Support request',
            category: ticket?.category || 'General',
            priority: ticket?.priority || 'Medium',
            status: ticket?.status || 'Open',
            description: ticket?.description || '',
            requesterUid: ticket?.requesterUid || '',
            requesterName: ticket?.requesterName || 'Unknown User',
            requesterEmail: ticket?.requesterEmail || '',
            assignedTo: ticket?.assignedTo || '',
            assignedAgentId: ticket?.assignedAgentId || '',
            assignedAgentName: ticket?.assignedAgentName || ticket?.assignedTo || '',
            firstResponseDueAt: toTimestampSeconds(ticket?.firstResponseDueAt),
            firstResponseAt: toTimestampSeconds(ticket?.firstResponseAt),
            resolutionDueAt: toTimestampSeconds(ticket?.resolutionDueAt),
            resolvedAt: toTimestampSeconds(ticket?.resolvedAt),
            createdAt: ticket?.createdAt || 0,
            updatedAt: ticket?.updatedAt || 0,
            updatedBy: ticket?.updatedBy || ticket?._syncOrigin || null,
        }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
};

const normalizeActivities = (rawActivities = {}) => {
    if (!rawActivities || Object.keys(rawActivities).length === 0) return [];

    return Object.entries(rawActivities)
        .map(([firebaseKey, activity]) => ({
            firebaseKey,
            id: activity?.id || firebaseKey,
            type: activity?.type || 'System',
            message: activity?.message || 'Activity recorded',
            user: activity?.user || activity?.email || 'System',
            ip: activity?.ip || 'N/A',
            status: activity?.status || 'success',
            timestamp: activity?.timestamp || activity?.createdAt || 0,
            createdAt: activity?.createdAt || activity?.timestamp || 0,
            updatedBy: activity?.updatedBy || activity?._syncOrigin || null,
        }))
        .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
};

const normalizeIncidents = (rawIncidents = {}) => {
    if (!rawIncidents || Object.keys(rawIncidents).length === 0) return [];

    return Object.entries(rawIncidents)
        .map(([firebaseKey, incident]) => ({
            firebaseKey,
            id: incident?.id || firebaseKey,
            alertId: incident?.alertId || '',
            title: incident?.title || 'Untitled incident',
            source: incident?.source || 'System',
            severity: incident?.severity || 'Warning',
            status: incident?.status || 'Open',
            owner: incident?.owner || 'Unassigned',
            playbookId: incident?.playbookId || 'generic',
            playbookTitle: incident?.playbookTitle || INCIDENT_PLAYBOOKS.generic.title,
            playbookSteps: Array.isArray(incident?.playbookSteps) ? incident.playbookSteps : INCIDENT_PLAYBOOKS.generic.steps,
            createdAt: incident?.createdAt || 0,
            updatedAt: incident?.updatedAt || 0,
            resolvedAt: incident?.resolvedAt || null,
            resolutionNotes: incident?.resolutionNotes || '',
            comments: Array.isArray(incident?.comments) ? incident.comments : [],
            updatedBy: incident?.updatedBy || incident?._syncOrigin || null,
        }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
};

const normalizeMaintenanceTasks = (rawTasks = {}) => {
    if (!rawTasks || Object.keys(rawTasks).length === 0) return [];

    return Object.entries(rawTasks)
        .map(([firebaseKey, task]) => ({
            firebaseKey,
            id: task?.id || firebaseKey,
            deviceId: task?.deviceId || 'N/A',
            deviceName: task?.deviceName || task?.deviceId || 'Unknown Device',
            taskType: task?.taskType || 'Inspection',
            priority: task?.priority || 'Medium',
            assignedTo: task?.assignedTo || 'Unassigned',
            scheduledFor: task?.scheduledFor || Math.floor(Date.now() / 1000),
            status: task?.status || 'Scheduled',
            notes: task?.notes || '',
            completedAt: task?.completedAt || null,
            createdAt: task?.createdAt || 0,
            updatedAt: task?.updatedAt || 0,
            updatedBy: task?.updatedBy || task?._syncOrigin || null,
        }))
        .sort((a, b) => (a.scheduledFor || 0) - (b.scheduledFor || 0));
};

const normalizeReportSchedules = (rawSchedules = {}) => {
    if (!rawSchedules || Object.keys(rawSchedules).length === 0) return [];

    return Object.entries(rawSchedules)
        .map(([firebaseKey, schedule]) => ({
            firebaseKey,
            id: schedule?.id || firebaseKey,
            name: schedule?.name || 'Scheduled report',
            frequency: schedule?.frequency || 'Weekly',
            format: schedule?.format || 'PDF',
            recipients: normalizeRecipients(schedule?.recipients),
            enabled: schedule?.enabled !== false,
            nextRunAt: schedule?.nextRunAt || null,
            lastRunAt: schedule?.lastRunAt || null,
            createdAt: schedule?.createdAt || 0,
            updatedAt: schedule?.updatedAt || 0,
            updatedBy: schedule?.updatedBy || schedule?._syncOrigin || null,
        }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
};

const normalizeCommands = (rawCommands = {}) => {
    if (!rawCommands || Object.keys(rawCommands).length === 0) return [];

    return Object.entries(rawCommands)
        .map(([firebaseKey, command]) => ({
            firebaseKey,
            id: command?.id || firebaseKey,
            deviceId: String(command?.deviceId || 'N/A'),
            command: String(command?.command || ''),
            payload: command?.payload || null,
            status: String(command?.status || 'queued').toLowerCase(),
            lifecycle: Array.isArray(command?.lifecycle) ? command.lifecycle : [],
            issuedBy: String(command?.issuedBy || 'System'),
            issuedByUid: String(command?.issuedByUid || ''),
            queuedAt: toTimestampSeconds(command?.queuedAt),
            sentAt: toTimestampSeconds(command?.sentAt),
            acknowledgedAt: toTimestampSeconds(command?.acknowledgedAt),
            failedAt: toTimestampSeconds(command?.failedAt),
            failureReason: String(command?.failureReason || ''),
            createdAt: toTimestampSeconds(command?.createdAt) || 0,
            updatedAt: toTimestampSeconds(command?.updatedAt) || 0,
            updatedBy: command?.updatedBy || command?._syncOrigin || null,
        }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
};

const normalizeAuditLogs = (rawLogs = {}) => {
    if (!rawLogs || Object.keys(rawLogs).length === 0) return [];

    return Object.entries(rawLogs)
        .map(([firebaseKey, log]) => ({
            firebaseKey,
            id: log?.id || firebaseKey,
            eventType: String(log?.eventType || 'system.event'),
            category: String(log?.category || 'system'),
            severity: String(log?.severity || 'info'),
            actorUid: String(log?.actorUid || ''),
            actorEmail: String(log?.actorEmail || ''),
            actorName: String(log?.actorName || ''),
            targetId: String(log?.targetId || ''),
            message: String(log?.message || 'Audit event recorded'),
            metadata: log?.metadata || null,
            createdAt: toTimestampSeconds(log?.createdAt) || 0,
        }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
};

const inferIncidentPlaybookId = (alert = {}, payload = {}) => {
    const source = `${alert?.title || ''} ${alert?.message || ''} ${alert?.triggerReason || ''}`.toLowerCase();
    const severity = String(payload?.severity || alert?.severity || '').toLowerCase();

    if (source.includes('offline') || source.includes('network') || source.includes('connect')) {
        return 'connectivity';
    }

    if (source.includes('auth') || source.includes('security') || source.includes('permission')) {
        return 'security';
    }

    if (severity === 'critical' || source.includes('temperature') || source.includes('thermal')) {
        return 'thermal';
    }

    return 'generic';
};

const mapAlertStatus = (status) => {
    if (status === 'resolved') return 'Resolved';
    if (status === 'warning') return 'Active';
    return 'New';
};

const mapAlertSeverity = (status) => {
    if (status === 'resolved') return 'Info';
    if (status === 'warning') return 'Warning';
    return 'Critical';
};

const buildNewAdminUserPayload = ({ name, email, targetRole, verificationSent, loginOtpEnabled, forcePasswordReset, emailjsSent, now }) => ({
    name,
    email,
    role: targetRole,
    status: 'Disabled',
    disabledReason: 'email_verification_pending',
    verificationPending: true,
    initials: toInitials(name),
    color: 'bg-blue-600',
    created: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
    createdAt: now,
    lastLogin: 'Never',
    emailVerified: false,
    emailVerificationSent: verificationSent,
    loginOtpEnabled: Boolean(loginOtpEnabled),
    emailOtpEnabled: Boolean(loginOtpEnabled),
    forcePasswordReset: Boolean(forcePasswordReset),
    passwordResetRequired: Boolean(forcePasswordReset),
    onboardingChannel: emailjsSent ? 'emailjs' : 'firebase-auth',
    assignedDevicesCount: 0,
    twoFactorEnabled: false,
    twoFactorMethod: '',
    _syncOrigin: 'web',
    updatedBy: 'web',
});

const buildAdminInvitePayload = ({ name, email, targetRole, verificationSent, emailjsSent, loginOtpEnabled, forcePasswordReset, currentUserUid, now, newAdminUid }) => ({
    id: newAdminUid,
    name,
    email,
    role: targetRole,
    status: verificationSent ? 'Verification Email Sent' : 'Invite Created',
    verificationSent,
    emailjsSent,
    loginOtpEnabled: Boolean(loginOtpEnabled),
    forcePasswordReset: Boolean(forcePasswordReset),
    createdAt: now,
    updatedAt: now,
    createdBy: currentUserUid || 'system',
    _syncOrigin: 'web',
    updatedBy: 'web',
});

const validateAdminCreation = (targetRole, isActorSuperAdmin, createsPrivilegedAccount, securityPolicy) => {
    if (targetRole === 'Super Admin') {
        throw new Error('Creating Super Admin accounts from this workflow is not allowed.');
    }
    if (!isActorSuperAdmin && createsPrivilegedAccount) {
        throw new Error('Only Super Admin can create admin accounts.');
    }
    if (createsPrivilegedAccount && securityPolicy.allowAdminCreation === false) {
        throw new Error('Admin creation is disabled by system policy.');
    }
};

// ─── Provider ─────────────────────────────────────────────────────────────────

export const DataProvider = ({ children }) => {
    const { currentUser } = useAuth();
    const currentUserRef = useRef(currentUser);
    const deviceConfigUnsubscribersRef = useRef(new Map());
    const escalationInFlightRef = useRef(new Set());
    const supportEscalationInFlightRef = useRef(new Set());
    const commandTimeoutInFlightRef = useRef(new Set());
    const reportScheduleInFlightRef = useRef(new Set());
    const alertDedupRef = useRef(new Map());
    const [users, setUsers] = useState([]);
    const [devices, setDevices] = useState([]);
    const [sensors, setSensors] = useState([]);
    const [alerts, setAlerts] = useState([]);
    const [supportTickets, setSupportTickets] = useState([]);
    const [commands, setCommands] = useState([]);
    const [auditLogs, setAuditLogs] = useState([]);
    const [activities, setActivities] = useState([]);
    const [incidents, setIncidents] = useState([]);
    const [maintenanceTasks, setMaintenanceTasks] = useState([]);
    const [reportSchedules, setReportSchedules] = useState([]);
    const [notificationReads, setNotificationReads] = useState({});
    const [settings, setSettings] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        currentUserRef.current = currentUser;
    }, [currentUser]);

    useEffect(() => {
        const uid = currentUser?.uid;
        if (!uid) return undefined;

        const heartbeatRef = ref(database, `system_monitoring/clients/${uid}`);

        const writeHeartbeat = () => {
            const now = Math.floor(Date.now() / 1000);
            return update(heartbeatRef, {
                uid,
                email: currentUser?.email || '',
                role: currentUser?.role || 'Unknown',
                client: 'web-dashboard',
                status: 'online',
                lastHeartbeatAt: now,
                _syncOrigin: 'web',
                updatedBy: 'web',
            }).catch(() => {});
        };

        void writeHeartbeat();
        const intervalId = setInterval(() => {
            void writeHeartbeat();
        }, 60000);

        return () => {
            clearInterval(intervalId);
            update(heartbeatRef, {
                status: 'offline',
                lastHeartbeatAt: Math.floor(Date.now() / 1000),
                _syncOrigin: 'web',
                updatedBy: 'web',
            }).catch(() => {});
        };
    }, [currentUser?.uid, currentUser?.email, currentUser?.role]);

    useEffect(() => {
        const uid = currentUser?.uid;
        if (!uid) {
            setNotificationReads({});
            return undefined;
        }

        const notificationReadsRef = ref(database, `notification_reads/${uid}`);
        const unsubscribe = onValue(notificationReadsRef, (snapshot) => {
            setNotificationReads(snapshot.val() || {});
        });

        return () => unsubscribe();
    }, [currentUser?.uid]);

    useEffect(() => {
        const usersRef    = ref(database, 'users');
        const devicesRef  = ref(database, 'devices');
        const sensorsRef  = ref(database, 'sensors');
        const alertsRef   = ref(database, 'alerts');
        const isSupportManager = isAdminRole(currentUser?.role);
        const supportTicketsRef = isSupportManager || !currentUser?.uid
            ? ref(database, 'support_tickets')
            : databaseQuery(
                ref(database, 'support_tickets'),
                orderByChild('requesterUid'),
                equalTo(currentUser.uid),
            );
        const commandsRef = ref(database, 'commands');
        const auditLogsRef = ref(database, 'audit_logs');
        const activitiesRef = ref(database, 'activities');
        const incidentsRef = ref(database, 'incidents');
        const maintenanceTasksRef = ref(database, 'maintenance_tasks');
        const reportSchedulesRef = ref(database, 'report_schedules');
        const settingsRef = ref(database, 'settings');

        const unsubUsers    = onValue(usersRef,    (s) => setUsers(normalizeUsers(s.val() || {})));
        const unsubDevices  = onValue(devicesRef,  (s) => setDevices(normalizeDevices(s.val() || {})));
        const unsubSensors  = onValue(sensorsRef,  (s) => setSensors(normalizeSensors(s.val() || {})));
        const unsubSettings = onValue(settingsRef, (s) => setSettings(s.val() || {}));

        const unsubAlerts = onValue(alertsRef, (s) => {
            setAlerts(normalizeAlerts(s.val() || {}));
        });

        const unsubSupportTickets = onValue(supportTicketsRef, (s) => {
            setSupportTickets(normalizeSupportTickets(s.val() || {}));
        });

        const unsubCommands = onValue(commandsRef, (s) => {
            setCommands(normalizeCommands(s.val() || {}));
        });

        const unsubAuditLogs = onValue(auditLogsRef, (s) => {
            setAuditLogs(normalizeAuditLogs(s.val() || {}));
        });

        const unsubActivities = onValue(activitiesRef, (s) => {
            setActivities(normalizeActivities(s.val() || {}));
        });

        const unsubIncidents = onValue(incidentsRef, (s) => {
            setIncidents(normalizeIncidents(s.val() || {}));
        });

        const unsubMaintenanceTasks = onValue(maintenanceTasksRef, (s) => {
            setMaintenanceTasks(normalizeMaintenanceTasks(s.val() || {}));
        });

        const unsubReportSchedules = onValue(reportSchedulesRef, (s) => {
            setReportSchedules(normalizeReportSchedules(s.val() || {}));
        });

        // Set loading to false after all data is fetched
        setLoading(false);

        return () => {
            unsubUsers();
            unsubDevices();
            unsubSensors();
            unsubAlerts();
            unsubSupportTickets();
            unsubCommands();
            unsubAuditLogs();
            unsubActivities();
            unsubIncidents();
            unsubMaintenanceTasks();
            unsubReportSchedules();
            unsubSettings();
        };
    }, [currentUser?.uid, currentUser?.role]);

    useEffect(() => {
        const userId = currentUser?.uid;
        if (!userId) return;

        const sync = async () => {
            const sharedAdminIds = Array.from(
                new Set(
                    users
                        .filter((user) => ['Admin', 'Super Admin'].includes(String(user?.role || '')))
                        .map((user) => user.id)
                        .filter(Boolean),
                ),
            );

            if (sharedAdminIds.length === 0 && userId) {
                sharedAdminIds.push(userId);
            }

            const deviceDocs = devices
                .filter((device) => device.syncOrigin !== 'mobile')
                .map((device) => ({
                    id: device.id,
                    data: buildFirestoreDeviceDoc(device),
                }));

            const sensorDocs = buildFirestoreSensorDocs(
                sensors.filter((sensor) => sensor.syncOrigin !== 'mobile'),
            );

            const alertDocs = alerts
                .filter((alert) => alert.syncOrigin !== 'mobile')
                .map((alert) => ({
                    id: alert.id,
                    data: buildFirestoreAlertDoc(alert),
                }));

            const sharedSubcollectionSync = sharedAdminIds.flatMap((targetUserId) => [
                syncSubcollection(targetUserId, 'devices', deviceDocs),
                syncSubcollection(targetUserId, 'sensors', sensorDocs),
                syncSubcollection(targetUserId, 'alerts', alertDocs),
            ]);

            await Promise.all([
                syncCollectionDocs(
                    collection(firestore, 'users'),
                    users
                        .filter((user) => user.syncOrigin !== 'mobile')
                        .map((user) => ({
                            id: user.id,
                            data: buildFirestoreUserDoc(user),
                        })),
                ),
                ...sharedSubcollectionSync,
            ]);
        };

        void sync();
    }, [currentUser?.uid, users, devices, sensors, alerts]);

    useEffect(() => {
        const userId = currentUser?.uid;
        if (!userId || !firestore) return undefined;

        const usersQuery = collection(firestore, 'users');
        const devicesQuery = collection(firestore, 'users', userId, 'devices');
        const sensorsQuery = collection(firestore, 'users', userId, 'sensors');

        const unsubscribeUsers = onSnapshot(usersQuery, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
                const data = change.doc.data() || {};
                const updatedBy = String(data.updatedBy || data._syncOrigin || '').toLowerCase();

                if (updatedBy === 'web') return;

                const userPath = `users/${change.doc.id}`;

                if (change.type === 'removed') {
                    remove(ref(database, userPath));
                    return;
                }

                set(ref(database, userPath), {
                    name: data.name || 'Unknown User',
                    email: data.email || '',
                    photoUrl: data.photoUrl || '',
                    role: data.role || 'Admin',
                    status: data.status || 'Active',
                    initials: data.initials || toInitials(data.name || ''),
                    color: data.color || 'bg-blue-600',
                    assignedDevicesCount: Number(data.assignedDevicesCount || 0),
                    lastLogin: data.lastLogin || 'Never',
                    created: data.created || 'N/A',
                    createdAt: toTimestampSeconds(data.createdAt) || Math.floor(Date.now() / 1000),
                    updatedAt: toTimestampSeconds(data.updatedAt) || Math.floor(Date.now() / 1000),
                    provider: data.provider || 'mobile',
                    _syncOrigin: 'mobile',
                    updatedBy: 'mobile',
                });
            });
        });

        const attachDeviceConfigListener = (deviceId) => {
            if (deviceConfigUnsubscribersRef.current.has(deviceId)) {
                return;
            }

            const configRef = doc(firestore, 'users', userId, 'devices', deviceId, 'config', 'settings');

            const unsubscribe = onSnapshot(configRef, (snapshot) => {
                if (!snapshot.exists()) return;

                const data = snapshot.data() || {};
                const updatedBy = String(data.updatedBy || data._syncOrigin || '').toLowerCase();

                if (updatedBy !== 'mobile') return;

                set(ref(database, `devices/${deviceId}/config/settings`), {
                    ...normalizeDeviceConfig(data),
                    _syncOrigin: 'mobile',
                });
            });

            deviceConfigUnsubscribersRef.current.set(deviceId, unsubscribe);
        };

        const detachDeviceConfigListener = (deviceId) => {
            const unsubscribe = deviceConfigUnsubscribersRef.current.get(deviceId);
            if (unsubscribe) {
                unsubscribe();
                deviceConfigUnsubscribersRef.current.delete(deviceId);
            }
        };

        const syncExistingDeviceConfigs = async () => {
            const existingDevices = await getDocs(devicesQuery);
            existingDevices.docs.forEach((document) => {
                attachDeviceConfigListener(document.id);
            });
        };

        void syncExistingDeviceConfigs();

        const unsubscribeDevices = onSnapshot(devicesQuery, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
                const data = change.doc.data() || {};
                const updatedBy = String(data.updatedBy || data._syncOrigin || '').toLowerCase();

                if (updatedBy === 'web') return;

                const devicePath = `devices/${change.doc.id}`;

                if (change.type === 'removed') {
                  remove(ref(database, devicePath));
                                    detachDeviceConfigListener(change.doc.id);
                  return;
                }

                const firestoreStatus = String(data.status || 'offline').toLowerCase();
                const lastSeenSeconds = toTimestampSeconds(data.lastSeen) || Math.floor(Date.now() / 1000);

                set(ref(database, devicePath), {
                    id: change.doc.id,
                    deviceId: data.deviceId || change.doc.id,
                    name: data.name || change.doc.id,
                    type: data.type || 'Sensor Device',
                    location: data.location || 'Unknown',
                    status: toDeviceOnlineStatus(firestoreStatus),
                    healthStatus: firestoreStatus,
                    lastSeen: lastSeenSeconds,
                    _syncOrigin: 'mobile',
                    updatedBy: 'mobile',
                });

                attachDeviceConfigListener(change.doc.id);
            });
        });

        const unsubscribeSensors = onSnapshot(sensorsQuery, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
                const data = change.doc.data() || {};
                const updatedBy = String(data.updatedBy || data._syncOrigin || '').toLowerCase();

                if (updatedBy === 'web') return;

                const sensorPath = `sensors/${change.doc.id}`;

                if (change.type === 'removed') {
                    remove(ref(database, sensorPath));
                    return;
                }

                const firestoreStatus = String(data.status || 'normal').toLowerCase();
                const value = Number(data.value ?? 0);
                const unit = String(data.unit || '');

                set(ref(database, sensorPath), {
                    id: change.doc.id,
                    deviceId: data.deviceId || 'N/A',
                    device: data.deviceId || 'N/A',
                    deviceName: data.name || data.deviceId || 'Unknown Device',
                    name: data.name || change.doc.id,
                    type: String(data.type || 'Unknown'),
                    location: data.location || 'N/A',
                    value,
                    unit,
                    reading: formatSensorReading(value, unit),
                    status: toSensorDisplayStatus(firestoreStatus),
                    updated: `Updated ${toRelativeTime(toTimestampSeconds(data.lastUpdate) || Math.floor(Date.now() / 1000))}`,
                    timestamp: toTimestampSeconds(data.lastUpdate) || Math.floor(Date.now() / 1000),
                    thresholdWarning: Number(data.thresholdWarning ?? 0),
                    thresholdCritical: Number(data.thresholdCritical ?? 0),
                    _syncOrigin: 'mobile',
                    updatedBy: 'mobile',
                });
            });
        });

        return () => {
            unsubscribeUsers();
            unsubscribeDevices();
            unsubscribeSensors();
            deviceConfigUnsubscribersRef.current.forEach((unsubscribe) => unsubscribe());
            deviceConfigUnsubscribersRef.current.clear();
        };
    }, [currentUser?.uid]);

    useEffect(() => {
        const userId = currentUser?.uid;
        if (!userId || !firestore) return undefined;

        const alertsQuery = firestoreQuery(
            collection(firestore, 'users', userId, 'alerts'),
            orderBy('time', 'desc'),
        );

        const systemSettings = settings?.system || settings || {};
        const cooldownCandidate = Number(systemSettings.alertDedupCooldownSeconds);
        const dedupCooldownSeconds = Number.isFinite(cooldownCandidate) && cooldownCandidate > 0
            ? cooldownCandidate
            : ALERT_DEDUP_COOLDOWN_SECONDS;

        const unsubscribe = onSnapshot(alertsQuery, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
                if (change.type === 'removed') return;

                const data = change.doc.data() || {};
                const updatedBy = String(data.updatedBy || data._syncOrigin || '').toLowerCase();

                if (updatedBy !== 'mobile') return;

                const now = Math.floor(Date.now() / 1000);
                const dedupSignature = [
                    data.deviceId || 'N/A',
                    data.sensorId || 'N/A',
                    data.title || data.description || 'system-alert',
                    data.status || 'new',
                ].join('|').toLowerCase();
                const seenAt = alertDedupRef.current.get(dedupSignature) || 0;

                if (now - seenAt < dedupCooldownSeconds) {
                    return;
                }

                alertDedupRef.current.set(dedupSignature, now);

                const status = String(data.status || '').toLowerCase();
                const mappedStatus = mapAlertStatus(status);

                update(ref(database, `alerts/${change.doc.id}`), {
                    id: change.doc.id,
                    deviceId: data.deviceId || 'N/A',
                    deviceName: data.sensorName || data.deviceId || 'Unknown Device',
                    sensorId: data.sensorId || 'N/A',
                    sensorType: data.sensorName || 'N/A',
                    message: data.description || data.title || 'System notification',
                    triggerReason: data.title || data.description || 'System notification',
                    severity: mapAlertSeverity(status),
                    location: data.location || 'N/A',
                    currentReading: data.currentValue ?? '',
                    thresholdLimit: data.threshold ?? '',
                    unit: data.unit || '',
                    status: mappedStatus,
                    createdAt: data.time?.seconds ? data.time.seconds : now,
                    updatedAt: now,
                    _syncOrigin: 'mobile',
                });
            });
        });

        return () => unsubscribe();
    }, [currentUser?.uid, settings]);

    const usersWithCounts = useMemo(() => {
        const counts = devices.reduce((acc, device) => {
            const assignedId = device?.assignedTo?.id;
            if (assignedId) acc[assignedId] = (acc[assignedId] || 0) + 1;
            return acc;
        }, {});

        return users.map((user) => ({
            ...user,
            assignedDevicesCount: counts[user.id] || user.assignedDevicesCount || 0,
        }));
    }, [users, devices]);

    const devicesWithHealth = useMemo(() => {
        const now = Math.floor(Date.now() / 1000);

        return devices.map((device) => {
            const publicId = String(device?.deviceId || device?.id || '');
            const deviceAlerts = alerts.filter((alert) => {
                const alertDeviceId = String(alert?.deviceId || '');
                const unresolved = String(alert?.status || '').toLowerCase() !== 'resolved';
                return unresolved && alertDeviceId === publicId;
            });

            const deviceSensors = sensors.filter((sensor) => String(sensor?.device || sensor?.deviceId || '') === publicId);

            const criticalAlerts = deviceAlerts.filter((alert) => String(alert?.severity || '').toLowerCase() === 'critical').length;
            const warningAlerts = deviceAlerts.filter((alert) => String(alert?.severity || '').toLowerCase() === 'warning').length;
            const sensorIssues = deviceSensors.filter((sensor) => {
                const status = String(sensor?.status || sensor?.rawStatus || '').toLowerCase();
                return status === 'warning' || status === 'critical' || status === 'offline';
            }).length;

            let score = 100;
            if (String(device?.status || '').toLowerCase() === 'offline') {
                score -= 40;
            }

            score -= (criticalAlerts * 25);
            score -= (warningAlerts * 12);
            score -= (sensorIssues * 7);

            const lastSeen = parseUnixSeconds(device?.lastSeenRaw);
            if (lastSeen) {
                const ageSeconds = Math.max(0, now - lastSeen);
                if (ageSeconds > DEVICE_OFFLINE_AFTER_SECONDS) {
                    score -= 15;
                }
            }

            const healthScore = clamp(Math.round(score), 0, 100);
            const getHealthTier = (s) => {
                if (s >= 80) return 'Excellent';
                if (s >= 60) return 'Good';
                if (s >= 40) return 'At Risk';
                return 'Critical';
            };
            const healthTier = getHealthTier(healthScore);

            return {
                ...device,
                healthScore,
                healthTier,
                unresolvedAlerts: deviceAlerts.length,
            };
        });
    }, [devices, alerts, sensors]);

    const logActivity = useCallback(async ({ type = 'System', message, status = 'success', ip = 'N/A', metadata = null }) => {
        try {
            const activityRef = push(ref(database, 'activities'));
            const actor = currentUserRef.current;

            await set(activityRef, {
                id: activityRef.key,
                type,
                message: String(message || 'Activity recorded'),
                user: actor?.name || actor?.email || 'System',
                email: actor?.email || '',
                ip,
                status,
                metadata,
                timestamp: Date.now(),
                createdAt: Math.floor(Date.now() / 1000),
                _syncOrigin: 'web',
                updatedBy: 'web',
            });
        } catch {
            // Activity logging should never block primary actions.
        }
    }, []);

    const logAuditEvent = useCallback(async ({
        eventType = 'system.event',
        category = 'system',
        severity = 'info',
        targetId = '',
        message = 'Audit event recorded',
        metadata = null,
    }) => {
        try {
            const auditRef = push(ref(database, 'audit_logs'));
            const actor = currentUserRef.current;
            const now = Math.floor(Date.now() / 1000);

            await set(auditRef, {
                id: auditRef.key,
                eventType,
                category,
                severity,
                targetId,
                message,
                metadata,
                actorUid: actor?.uid || '',
                actorEmail: actor?.email || '',
                actorName: actor?.name || actor?.email || 'System',
                createdAt: now,
                _syncOrigin: 'web',
                updatedBy: 'web',
            });
        } catch {
            // Audit logging should never block primary actions.
        }
    }, []);

    const resolvedRolePermissions = useMemo(() => {
        const systemSettings = settings?.system || settings || {};
        const configured = systemSettings?.rolePermissions;

        if (!configured || typeof configured !== 'object') {
            return DEFAULT_ROLE_PERMISSIONS;
        }

        return {
            ...DEFAULT_ROLE_PERMISSIONS,
            ...configured,
        };
    }, [settings]);

    const securityPolicy = useMemo(() => {
        const systemSettings = settings?.system || settings || {};
        const configured = systemSettings?.securityPolicy;

        if (!configured || typeof configured !== 'object') {
            return DEFAULT_SECURITY_POLICY;
        }

        return {
            ...DEFAULT_SECURITY_POLICY,
            ...configured,
        };
    }, [settings]);

    const hasPermission = useCallback((permission) => {
        if (!permission) return true;

        const role = normalizeRole(currentUser?.role);
        const rolePermissions = resolvedRolePermissions[role] || [];
        if (rolePermissions.includes('*') || rolePermissions.includes(permission)) {
            return true;
        }

        const customPermissions = currentUser?.permissions;
        if (customPermissions && typeof customPermissions === 'object') {
            if (customPermissions.all === true) return true;
            if (customPermissions[permission] === true) return true;
        }

        return false;
    }, [currentUser, resolvedRolePermissions]);

    const requirePermission = useCallback((permission, allowedRoles = []) => {
        if (hasPermission(permission)) {
            return;
        }

        const role = normalizeRole(currentUser?.role);
        if (allowedRoles.includes(role)) {
            return;
        }

        throw new Error('You do not have permission to perform this action.');
    }, [hasPermission, currentUser?.role]);

    const isNotificationRead = useCallback((type, id) => {
        const key = buildNotificationReadKey(type, id);
        if (!key) return false;

        const value = notificationReads?.[key];
        if (value === true) return true;
        if (value && typeof value === 'object') {
            return Boolean(value.readAt || value.read === true);
        }

        return false;
    }, [notificationReads]);

    const markNotificationRead = useCallback(async ({ type = 'item', id }) => {
        const uid = currentUserRef.current?.uid;
        const key = buildNotificationReadKey(type, id);
        if (!uid || !key) return;

        const now = Math.floor(Date.now() / 1000);
        await update(ref(database, `notification_reads/${uid}`), {
            [key]: {
                type: String(type || 'item'),
                id: String(id || ''),
                read: true,
                readAt: now,
                updatedAt: now,
                _syncOrigin: 'web',
                updatedBy: 'web',
            },
        });
    }, []);

    const markNotificationsRead = useCallback(async (items = []) => {
        const uid = currentUserRef.current?.uid;
        if (!uid || !Array.isArray(items) || items.length === 0) return;

        const now = Math.floor(Date.now() / 1000);
        const payload = {};

        items.forEach((item) => {
            const key = buildNotificationReadKey(item?.type || 'item', item?.id);
            if (!key) return;

            payload[key] = {
                type: String(item?.type || 'item'),
                id: String(item?.id || ''),
                read: true,
                readAt: now,
                updatedAt: now,
                _syncOrigin: 'web',
                updatedBy: 'web',
            };
        });

        if (Object.keys(payload).length === 0) return;

        await update(ref(database, `notification_reads/${uid}`), payload);
    }, []);

    useEffect(() => {
        const systemSettings = settings?.system || settings || {};
        const enabledRaw = systemSettings.autoEscalationEnabled;
        const escalationEnabled = enabledRaw === undefined ? true : Boolean(enabledRaw);

        if (!escalationEnabled) {
            return undefined;
        }

        const delayCandidate = Number(systemSettings.escalationDelay ?? 15);
        const escalationDelayMinutes = Number.isFinite(delayCandidate) && delayCandidate > 0
            ? delayCandidate
            : 15;

        const runEscalationPass = async () => {
            const now = Math.floor(Date.now() / 1000);
            const thresholdSeconds = escalationDelayMinutes * 60;

            const candidates = alerts.filter((alert) => {
                const key = alert?.firebaseKey || alert?.id;
                if (!key || escalationInFlightRef.current.has(key)) return false;

                const normalizedStatus = String(alert?.status || '').toLowerCase();
                const isUnacknowledged = normalizedStatus === 'new' || normalizedStatus === 'active';
                if (!isUnacknowledged) return false;

                const createdAt = parseUnixSeconds(alert?.createdAt)
                    || parseUnixSeconds(alert?.timestamp)
                    || parseUnixSeconds(alert?.triggeredAt);

                if (!createdAt) return false;

                const alreadyEscalated = Boolean(alert?.escalated || alert?.escalatedAt || normalizedStatus === 'escalated');
                if (alreadyEscalated) return false;

                return (now - createdAt) >= thresholdSeconds;
            });

            if (candidates.length === 0) return;

            await Promise.all(candidates.map(async (alert) => {
                const key = alert.firebaseKey || alert.id;
                escalationInFlightRef.current.add(key);

                try {
                    await update(ref(database, `alerts/${key}`), {
                        status: 'Escalated',
                        escalated: true,
                        escalatedAt: now,
                        escalationLevel: 'Level 1',
                        escalationReason: `No acknowledgement within ${escalationDelayMinutes} minutes`,
                        updatedAt: now,
                        _syncOrigin: 'web',
                        updatedBy: 'web',
                    });

                    await logActivity({
                        type: 'Alert Escalation',
                        message: `Alert ${alert.id || key} escalated automatically after ${escalationDelayMinutes} minutes.`,
                        status: 'warning',
                        metadata: {
                            alertId: alert.id || key,
                            deviceId: alert.deviceId || null,
                            severity: alert.severity || null,
                            mode: 'auto',
                        },
                    });
                } finally {
                    escalationInFlightRef.current.delete(key);
                }
            }));
        };

        void runEscalationPass();

        const intervalId = setInterval(() => {
            void runEscalationPass();
        }, 60000);

        return () => clearInterval(intervalId);
    }, [alerts, settings, logActivity]);

    useEffect(() => {
        const systemSettings = settings?.system || settings || {};
        const supportSettings = systemSettings.support || {};
        const escalationEnabled = supportSettings.ticketAutoEscalationEnabled !== false;

        if (!escalationEnabled) {
            return undefined;
        }

        const delayCandidate = Number(supportSettings.ticketEscalationDelayMinutes ?? 30);
        const escalationDelayMinutes = Number.isFinite(delayCandidate) && delayCandidate > 0
            ? delayCandidate
            : 30;

        const runSupportEscalationPass = async () => {
            const now = Math.floor(Date.now() / 1000);
            const thresholdSeconds = escalationDelayMinutes * 60;

            const candidates = supportTickets.filter((ticket) => {
                const key = ticket?.firebaseKey || ticket?.id;
                if (!key || supportEscalationInFlightRef.current.has(key)) return false;

                const status = String(ticket?.status || '').toLowerCase();
                if (status === 'resolved') return false;

                const priority = String(ticket?.priority || '').toLowerCase();
                if (priority !== 'high') return false;

                const alreadyEscalated = Boolean(ticket?.escalated || ticket?.escalatedAt || ticket?.escalationLevel);
                if (alreadyEscalated) return false;

                const createdAt = toTimestampSeconds(ticket?.createdAt) || 0;
                if (!createdAt) return false;

                return (now - createdAt) >= thresholdSeconds;
            });

            if (candidates.length === 0) return;

            await Promise.all(candidates.map(async (ticket) => {
                const key = ticket.firebaseKey || ticket.id;
                supportEscalationInFlightRef.current.add(key);

                try {
                    await update(ref(database, `support_tickets/${key}`), {
                        escalated: true,
                        escalatedAt: now,
                        escalationLevel: 'Level 1',
                        escalationReason: `No resolution progress within ${escalationDelayMinutes} minutes for high priority ticket`,
                        updatedAt: now,
                        _syncOrigin: 'web',
                        updatedBy: 'web',
                    });

                    await logActivity({
                        type: 'Support Escalation',
                        message: `Support ticket ${ticket.id || key} escalated automatically.`,
                        status: 'warning',
                        metadata: {
                            ticketId: ticket.id || key,
                            mode: 'auto',
                            escalationDelayMinutes,
                        },
                    });

                    await logAuditEvent({
                        eventType: 'support.ticket.escalated',
                        category: 'support',
                        severity: 'warning',
                        targetId: ticket.id || key,
                        message: `Automatic escalation applied to support ticket ${ticket.id || key}.`,
                        metadata: {
                            mode: 'auto',
                            escalationDelayMinutes,
                        },
                    });
                } finally {
                    supportEscalationInFlightRef.current.delete(key);
                }
            }));
        };

        void runSupportEscalationPass();
        const intervalId = setInterval(() => {
            void runSupportEscalationPass();
        }, 60000);

        return () => clearInterval(intervalId);
    }, [supportTickets, settings, logActivity, logAuditEvent]);

    useEffect(() => {
        if (commands.length === 0) {
            return undefined;
        }

        const systemSettings = settings?.system || settings || {};
        const timeoutCandidate = Number(systemSettings.commandTimeoutSeconds);
        const commandTimeoutSeconds = Number.isFinite(timeoutCandidate) && timeoutCandidate > 0
            ? timeoutCandidate
            : COMMAND_TIMEOUT_SECONDS;

        const runCommandTimeoutPass = async () => {
            const now = Math.floor(Date.now() / 1000);

            const staleCommands = commands.filter((command) => {
                const key = command?.firebaseKey || command?.id;
                if (!key || commandTimeoutInFlightRef.current.has(key)) return false;

                const status = String(command?.status || '').toLowerCase();
                if (status !== 'queued' && status !== 'sent') return false;

                const startedAt = command?.sentAt || command?.queuedAt || command?.createdAt || 0;
                if (!startedAt) return false;

                return (now - startedAt) >= commandTimeoutSeconds;
            });

            if (staleCommands.length === 0) return;

            await Promise.all(staleCommands.map(async (command) => {
                const key = command.firebaseKey || command.id;
                commandTimeoutInFlightRef.current.add(key);

                try {
                    await update(ref(database, `commands/${key}`), {
                        status: 'failed',
                        failedAt: now,
                        failureReason: 'Command timeout while awaiting acknowledgement',
                        updatedAt: now,
                        _syncOrigin: 'web',
                        updatedBy: 'web',
                    });

                    await logActivity({
                        type: 'Command Lifecycle',
                        message: `Command ${command.id || key} timed out and marked as failed.`,
                        status: 'warning',
                        metadata: { commandId: command.id || key, deviceId: command.deviceId || null },
                    });

                    await logAuditEvent({
                        eventType: 'command.timeout',
                        category: 'commands',
                        severity: 'warning',
                        targetId: command.id || key,
                        message: `Command ${command.id || key} failed due to timeout.`,
                        metadata: { deviceId: command.deviceId || null },
                    });
                } finally {
                    commandTimeoutInFlightRef.current.delete(key);
                }
            }));
        };

        void runCommandTimeoutPass();
        const intervalId = setInterval(() => {
            void runCommandTimeoutPass();
        }, 15000);

        return () => clearInterval(intervalId);
    }, [commands, settings, logActivity, logAuditEvent]);

    // ── User CRUD ──────────────────────────────────────────────────────────────

    const addUser = async (userData) => {
        requirePermission('users.manage', ['Admin', 'Super Admin']);
        const newRef = push(ref(database, 'users'));
        await set(newRef, {
            ...userData,
            _syncOrigin: 'web',
            updatedBy: 'web',
            createdAt: Math.floor(Date.now() / 1000),
        });

        await logActivity({
            type: 'User Created',
            message: `User account created: ${userData?.email || newRef.key}`,
            metadata: { userId: newRef.key, role: userData?.role || 'Admin' },
        });

        await logAuditEvent({
            eventType: 'user.created',
            category: 'users',
            severity: 'info',
            targetId: newRef.key,
            message: `User ${userData?.email || newRef.key} created.`,
            metadata: { role: userData?.role || 'Admin' },
        });
    };

    const updateUser = async (userId, updates) => {
        requirePermission('users.manage', ['Admin', 'Super Admin']);
        await update(ref(database, `users/${userId}`), {
            ...updates,
            _syncOrigin: 'web',
            updatedBy: 'web',
            updatedAt: Math.floor(Date.now() / 1000),
        });

        let updateMessage = `User ${userId} profile updated.`;
        if (updates?.role) {
            updateMessage = `User ${userId} role changed to ${updates.role}.`;
        } else if (updates?.status) {
            updateMessage = `User ${userId} status changed to ${updates.status}.`;
        }

        await logActivity({
            type: updates?.role || updates?.status ? 'Permission Change' : 'User Updated',
            message: updateMessage,
            status: updates?.status === 'Disabled' ? 'warning' : 'success',
            metadata: { userId, updates },
        });

        let auditMessage = `User ${userId} updated.`;
        if (updates?.role) {
            auditMessage = `Role changed for user ${userId} to ${updates.role}.`;
        }

        await logAuditEvent({
            eventType: updates?.role ? 'user.role.updated' : 'user.updated',
            category: 'users',
            severity: updates?.status === 'Disabled' ? 'warning' : 'info',
            targetId: userId,
            message: auditMessage,
            metadata: { updates },
        });
    };

    const removeUser = async (userId) => {
        requirePermission('users.manage', ['Super Admin']);

        if (normalizeRole(currentUser?.role) !== 'Super Admin') {
            throw new Error('Only Super Admin can delete users.');
        }

        if (securityPolicy.allowUserDeletion === false) {
            throw new Error('User deletion is disabled by system policy.');
        }

        const actorUid = currentUser?.uid || '';
        if (actorUid && userId === actorUid) {
            throw new Error('You cannot delete your own account while signed in.');
        }

        const targetUser = users.find((item) => item.id === userId);
        if (!targetUser) {
            throw new Error('User not found.');
        }

        if (normalizeRole(targetUser.role) === 'Super Admin') {
            throw new Error('Deleting Super Admin accounts is blocked to prevent lockout.');
        }

        const now = Math.floor(Date.now() / 1000);
        const assignedDevices = devices.filter((device) => {
            const assignedTo = device?.assignedTo;
            if (!assignedTo) return false;
            if (typeof assignedTo === 'string') return assignedTo === userId;
            return assignedTo?.id === userId || assignedTo?.uid === userId;
        });

        if (assignedDevices.length > 0) {
            await Promise.all(assignedDevices.map(async (device) => {
                await update(ref(database, `devices/${device.id}`), {
                    assignedTo: null,
                    updatedAt: now,
                    _syncOrigin: 'web',
                    updatedBy: 'web',
                });
            }));
        }

        await Promise.all([
            remove(ref(database, `users/${userId}`)),
            remove(ref(database, `otp_sessions/${userId}`)).catch(() => {}),
        ]);

        await logActivity({
            type: 'User Removed',
            message: `User ${targetUser.email || userId} removed by Super Admin.`,
            status: 'warning',
            metadata: {
                userId,
                email: targetUser.email || '',
                unassignedDevices: assignedDevices.map((device) => device.id),
            },
        });

        await logAuditEvent({
            eventType: 'user.removed',
            category: 'users',
            severity: 'warning',
            targetId: userId,
            message: `User ${targetUser.email || userId} removed by Super Admin.`,
            metadata: {
                email: targetUser.email || '',
                unassignedDevices: assignedDevices.map((device) => device.id),
            },
        });
    };

    // ── Device CRUD ────────────────────────────────────────────────────────────

    const addDevice = async (deviceData) => {
        requirePermission('devices.manage', ['Admin', 'Super Admin']);
        const fallbackDeviceId = `DEV-${String(devices.length + 1).padStart(3, '0')}`;
        const deviceId = String(deviceData?.deviceId || deviceData?.id || fallbackDeviceId);
        const ip = String(deviceData?.ip || `192.168.1.${Math.min(250, 100 + devices.length + 1)}`);
        const firmware = String(deviceData?.firmware || 'v1.0.0');
        const normalizedDeviceId = deviceId.trim().toUpperCase();
        const normalizedIp = ip.trim();

        if (!/^DEV-\d{3,6}$/.test(normalizedDeviceId)) {
            throw new Error('Invalid Device ID format. Expected DEV-001 style.');
        }

        if (!/^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(normalizedIp)) {
            throw new Error('Invalid IP address format.');
        }

        const duplicateDeviceId = devices.some((device) => {
            const existingId = String(device?.deviceId || device?.id || '').trim().toUpperCase();
            return existingId === normalizedDeviceId;
        });

        if (duplicateDeviceId) {
            throw new Error(`Device ID ${normalizedDeviceId} already exists.`);
        }

        const duplicateIp = devices.some((device) => String(device?.ip || '').trim() === normalizedIp);
        if (duplicateIp) {
            throw new Error(`IP address ${normalizedIp} is already used by another device.`);
        }

        const newRef = push(ref(database, 'devices'));
        await set(newRef, {
            ...deviceData,
            id: normalizedDeviceId,
            deviceId: normalizedDeviceId,
            ip: normalizedIp,
            firmware,
            _syncOrigin: 'web',
            updatedBy: 'web',
            createdAt: Math.floor(Date.now() / 1000),
        });

        await logActivity({
            type: 'Device Added',
            message: `Device added: ${deviceData?.name || normalizedDeviceId}`,
            metadata: { deviceFirebaseKey: newRef.key, deviceId: normalizedDeviceId },
        });

        await logAuditEvent({
            eventType: 'device.created',
            category: 'devices',
            severity: 'info',
            targetId: normalizedDeviceId,
            message: `Device ${normalizedDeviceId} created.`,
            metadata: { firebaseKey: newRef.key, name: deviceData?.name || '' },
        });
    };

    const updateDevice = async (deviceId, updates) => {
        requirePermission('devices.manage', ['Admin', 'Super Admin']);
        await update(ref(database, `devices/${deviceId}`), {
            ...updates,
            _syncOrigin: 'web',
            updatedBy: 'web',
            updatedAt: Math.floor(Date.now() / 1000),
        });

        await logActivity({
            type: 'Device Updated',
            message: `Device ${deviceId} updated.`,
            metadata: { deviceId, updates },
        });

        await logAuditEvent({
            eventType: 'device.updated',
            category: 'devices',
            severity: 'info',
            targetId: deviceId,
            message: `Device ${deviceId} updated.`,
            metadata: { updates },
        });
    };

    const removeDevice = async (deviceId) => {
        requirePermission('devices.manage', ['Admin', 'Super Admin']);
        const device = devices.find((item) => item.id === deviceId || item.deviceId === deviceId);
        const key = device?.id || deviceId;

        await remove(ref(database, `devices/${key}`));

        await logActivity({
            type: 'Device Removed',
            message: `Device ${device?.deviceId || key} removed.`,
            status: 'warning',
            metadata: { deviceId: device?.deviceId || key },
        });

        await logAuditEvent({
            eventType: 'device.removed',
            category: 'devices',
            severity: 'warning',
            targetId: device?.deviceId || key,
            message: `Device ${device?.deviceId || key} removed.`,
        });
    };

    // ── Sensor CRUD ────────────────────────────────────────────────────────────

    const addSensor = async (sensorData) => {
        requirePermission('sensors.manage', ['Admin', 'Super Admin']);
        const newRef = push(ref(database, 'sensors'));
        await set(newRef, {
            ...sensorData,
            _syncOrigin: 'web',
            updatedBy: 'web',
            createdAt: Math.floor(Date.now() / 1000),
        });

        await logActivity({
            type: 'Sensor Added',
            message: `Sensor added: ${sensorData?.name || sensorData?.type || newRef.key}`,
            metadata: { sensorId: newRef.key },
        });
    };

    const updateSensor = async (sensorId, updates) => {
        requirePermission('sensors.manage', ['Admin', 'Super Admin']);
        await update(ref(database, `sensors/${sensorId}`), {
            ...updates,
            _syncOrigin: 'web',
            updatedBy: 'web',
            updatedAt: Math.floor(Date.now() / 1000),
        });

        await logActivity({
            type: 'Sensor Updated',
            message: `Sensor ${sensorId} updated.`,
            metadata: { sensorId, updates },
        });
    };

    // ── Alert Actions ──────────────────────────────────────────────────────────

    const updateAlertStatus = async (alertId, newStatus, options = {}) => {
        requirePermission('alerts.manage', ['Admin', 'Super Admin']);
        // Find alert by id or firebaseKey
        const alert = alerts.find((a) => a.id === alertId || a.firebaseKey === alertId);
        const key = alert?.firebaseKey || alertId;

        const normalizedStatus = String(newStatus || '').toLowerCase();
        const isEscalated = normalizedStatus === 'escalated';

        const now = Math.floor(Date.now() / 1000);
        
        let escalatedAt = alert?.escalatedAt || null;
        let escalationLevel = alert?.escalationLevel || null;
        let escalationReason = alert?.escalationReason || null;
        
        if (isEscalated) {
            escalatedAt = now;
            escalationLevel = options.level || 'Level 1';
            escalationReason = options.reason || 'Escalated by operator';
        }

        await update(ref(database, `alerts/${key}`), {
            status: newStatus,
            escalated: isEscalated || alert?.escalated === true,
            escalatedAt,
            escalationLevel,
            escalationReason,
            updatedAt: Math.floor(Date.now() / 1000),
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await logActivity({
            type: isEscalated ? 'Alert Escalation' : 'Alert Status Change',
            message: `Alert ${alert?.id || key} set to ${newStatus}.`,
            status: isEscalated ? 'warning' : 'success',
            metadata: {
                alertId: alert?.id || key,
                previousStatus: alert?.status || null,
                newStatus,
                reason: options.reason || null,
            },
        });

        await logAuditEvent({
            eventType: isEscalated ? 'alert.escalated' : 'alert.status.updated',
            category: 'alerts',
            severity: isEscalated ? 'warning' : 'info',
            targetId: alert?.id || key,
            message: `Alert ${alert?.id || key} set to ${newStatus}.`,
            metadata: {
                previousStatus: alert?.status || null,
                newStatus,
                reason: options.reason || null,
            },
        });
    };

    // ── Create Admin User ──────────────────────────────────────────────────────

    const createAdmin = async ({
        name,
        email,
        password,
        role = 'Admin',
        loginOtpEnabled = true,
        forcePasswordReset = false,
    }) => {
        requirePermission('users.manage', ['Admin', 'Super Admin']);

        const actorRole = normalizeRole(currentUser?.role);
        const targetRole = normalizeRole(role || 'Admin');
        const isActorSuperAdmin = actorRole === 'Super Admin';
        const createsPrivilegedAccount = targetRole === 'Admin' || targetRole === 'Super Admin';

        validateAdminCreation(targetRole, isActorSuperAdmin, createsPrivilegedAccount, securityPolicy);

        const credential = await createUserWithEmailAndPassword(secondaryAuth, email, password);
        const newAdmin = credential.user;
        const now = Math.floor(Date.now() / 1000);

        let verificationSent = false;
        try {
            await sendEmailVerification(newAdmin);
            verificationSent = true;
        } catch {
            verificationSent = false;
        }

        const emailjsPayload = {
            to_name: name,
            to_email: email,
            admin_role: targetRole,
            app_name: 'iPredict Admin Dashboard',
            verification_status: verificationSent ? 'sent' : 'pending',
            login_otp_enabled: loginOtpEnabled ? 'enabled' : 'disabled',
            force_password_reset: forcePasswordReset ? 'enabled' : 'disabled',
            dashboard_url: globalThis.window === undefined ? '' : globalThis.window.location.origin,
            created_by: currentUser?.name || currentUser?.email || actorRole || 'Admin',
        };

        let emailjsSent = false;
        if (hasAdminInviteEmailConfig()) {
            try {
                await sendAdminInviteEmail(emailjsPayload);
                emailjsSent = true;
            } catch {
                emailjsSent = false;
            }
        }

        const userPayload = buildNewAdminUserPayload({
            name, email, targetRole, verificationSent, loginOtpEnabled, forcePasswordReset, emailjsSent, now
        });
        await set(ref(database, `users/${newAdmin.uid}`), userPayload);

        const invitePayload = buildAdminInvitePayload({
            name, email, targetRole, verificationSent, emailjsSent, loginOtpEnabled, forcePasswordReset, currentUserUid: currentUser?.uid, now, newAdminUid: newAdmin.uid
        });
        await set(ref(database, `admin_invites/${newAdmin.uid}`), invitePayload);

        const accountLabel = targetRole === 'User' ? 'User' : 'Admin';

        await logActivity({
            type: 'Permission Change',
            message: verificationSent
                ? `${accountLabel} account created: ${email} (${targetRole}) with verification email sent.`
                : `${accountLabel} account created: ${email} (${targetRole}). Verification email could not be sent.`,
            metadata: {
                userId: newAdmin.uid,
                role: targetRole,
                verificationSent,
                emailjsSent,
                loginOtpEnabled,
                forcePasswordReset,
            },
        });

        await logAuditEvent({
            eventType: targetRole === 'User' ? 'user.created' : 'admin.created',
            category: 'users',
            severity: targetRole === 'User' ? 'info' : 'warning',
            targetId: newAdmin.uid,
            message: `${accountLabel} account created for ${email}.`,
            metadata: { role: targetRole, verificationSent, emailjsSent, loginOtpEnabled, forcePasswordReset },
        });

        await signOut(secondaryAuth);
        return { uid: newAdmin.uid, email: newAdmin.email, verificationSent, emailjsSent };
    };

    const addSupportTicket = async ({ subject, category, priority, description }) => {
        if (!currentUser) {
            throw new Error('You must be signed in to submit a support ticket.');
        }

        requirePermission('support.create', ['Admin', 'Super Admin', 'User']);

        const now = Math.floor(Date.now() / 1000);
        const systemSettings = settings?.system || settings || {};
        const supportSettings = systemSettings?.support || {};

        const firstResponseCandidate = Number(supportSettings?.firstResponseSlaMinutes);
        const resolutionCandidate = Number(supportSettings?.resolutionSlaMinutes);
        const firstResponseSlaMinutes = Number.isFinite(firstResponseCandidate) && firstResponseCandidate > 0
            ? firstResponseCandidate
            : 15;
        const resolutionSlaMinutes = Number.isFinite(resolutionCandidate) && resolutionCandidate > 0
            ? resolutionCandidate
            : 240;

        const currentUserName = currentUser?.name || currentUser?.email || 'Admin User';
        const currentUserEmail = currentUser?.email || '';
        const currentUserUid = currentUser?.uid || '';
        const supportAgents = users.filter((user) => {
            const role = String(user?.role || '').toLowerCase();
            return role === 'admin' || role === 'super admin';
        });
        const autoAssignEnabled = supportSettings?.autoAssignOnlineAgents !== false;
        const assignedAgent = autoAssignEnabled
            ? (supportAgents.find((user) => user?.isOnline) || null)
            : null;

        const newRef = push(ref(database, 'support_tickets'));

        await set(newRef, {
            id: newRef.key,
            subject,
            category,
            priority,
            description,
            status: 'Open',
            requesterUid: currentUserUid,
            requesterName: currentUserName,
            requesterEmail: currentUserEmail,
            assignedTo: assignedAgent?.name || '',
            assignedAgentId: assignedAgent?.id || '',
            assignedAgentName: assignedAgent?.name || '',
            firstResponseDueAt: now + (firstResponseSlaMinutes * 60),
            firstResponseAt: null,
            resolutionDueAt: now + (resolutionSlaMinutes * 60),
            resolvedAt: null,
            createdAt: now,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await logActivity({
            type: 'Support Ticket',
            message: `Support ticket created: ${subject}`,
            metadata: { ticketId: newRef.key, priority, category },
        });

        await logAuditEvent({
            eventType: 'support.ticket.created',
            category: 'support',
            severity: String(priority || '').toLowerCase() === 'high' ? 'warning' : 'info',
            targetId: newRef.key,
            message: `Support ticket ${newRef.key} created.`,
            metadata: { subject, category, priority, requesterUid: currentUserUid },
        });

        return newRef.key;
    };

    const updateSupportTicketStatus = async (ticketId, updates) => {
        requirePermission('support.manage', ['Admin', 'Super Admin']);
        const ticket = supportTickets.find((item) => item.id === ticketId || item.firebaseKey === ticketId);
        const key = ticket?.firebaseKey || ticketId;
        const now = Math.floor(Date.now() / 1000);
        const nextUpdates = {
            ...updates,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        };

        const normalizedStatus = String(updates?.status || '').toLowerCase();
        const isWorkStarted = normalizedStatus === 'in progress' || normalizedStatus === 'resolved';
        if (isWorkStarted && !ticket?.firstResponseAt && !updates?.firstResponseAt) {
            nextUpdates.firstResponseAt = now;
        }

        if (normalizedStatus === 'resolved' && !updates?.resolvedAt) {
            nextUpdates.resolvedAt = now;
        }

        if (normalizedStatus && normalizedStatus !== 'resolved' && updates?.resolvedAt === undefined) {
            nextUpdates.resolvedAt = null;
        }

        await update(ref(database, `support_tickets/${key}`), {
            ...nextUpdates,
        });

        await logActivity({
            type: 'Support Ticket',
            message: `Support ticket ${ticket?.id || key} updated.`,
            metadata: { ticketId: ticket?.id || key, updates: nextUpdates },
        });

        await logAuditEvent({
            eventType: 'support.ticket.updated',
            category: 'support',
            severity: String(nextUpdates?.status || '').toLowerCase() === 'resolved' ? 'info' : 'warning',
            targetId: ticket?.id || key,
            message: `Support ticket ${ticket?.id || key} updated.`,
            metadata: { updates: nextUpdates },
        });
    };

    const removeSupportTicket = async (ticketId) => {
        requirePermission('support.manage', ['Admin', 'Super Admin']);
        const ticket = supportTickets.find((item) => item.id === ticketId || item.firebaseKey === ticketId);
        const key = ticket?.firebaseKey || ticketId;

        await remove(ref(database, `support_tickets/${key}`));

        await logActivity({
            type: 'Support Ticket',
            message: `Support ticket ${ticket?.id || key} deleted.`,
            status: 'warning',
            metadata: { ticketId: ticket?.id || key },
        });

        await logAuditEvent({
            eventType: 'support.ticket.removed',
            category: 'support',
            severity: 'warning',
            targetId: ticket?.id || key,
            message: `Support ticket ${ticket?.id || key} removed.`,
        });
    };

    const resolveFirebaseKey = (items, itemId) => {
        const match = items.find((item) => item.id === itemId || item.firebaseKey === itemId);
        return match?.firebaseKey || itemId;
    };

    const toSecondsFromInput = (value) => {
        const normalized = parseUnixSeconds(value);
        if (normalized !== null) return normalized;

        const parsed = Date.parse(String(value || ''));
        if (!Number.isNaN(parsed)) return Math.floor(parsed / 1000);

        return Math.floor(Date.now() / 1000);
    };

    const createIncidentFromAlert = async (alertId, payload = {}) => {
        requirePermission('incidents.manage', ['Admin', 'Super Admin']);

        const alert = alerts.find((item) => item.id === alertId || item.firebaseKey === alertId);
        const alertKey = alert?.firebaseKey || alertId;
        const now = Math.floor(Date.now() / 1000);
        const incidentRef = push(ref(database, 'incidents'));

        const playbookId = payload.playbookId || inferIncidentPlaybookId(alert, payload);
        const playbook = INCIDENT_PLAYBOOKS[playbookId] || INCIDENT_PLAYBOOKS.generic;

        await set(incidentRef, {
            id: incidentRef.key,
            alertId: alert?.id || alertKey,
            title: payload.title || `Incident for alert ${alert?.id || alertKey}`,
            source: payload.source || alert?.deviceName || alert?.deviceId || 'System',
            severity: payload.severity || alert?.severity || 'Warning',
            status: payload.status || 'Open',
            owner: payload.owner || currentUser?.name || currentUser?.email || 'Unassigned',
            playbookId: playbook.id,
            playbookTitle: playbook.title,
            playbookSteps: playbook.steps,
            comments: [],
            createdAt: now,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await update(ref(database, `alerts/${alertKey}`), {
            incidentId: incidentRef.key,
            hasIncident: true,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await logActivity({
            type: 'Incident',
            message: `Incident created for alert ${alert?.id || alertKey}.`,
            status: 'warning',
            metadata: { incidentId: incidentRef.key, alertId: alert?.id || alertKey },
        });

        await logAuditEvent({
            eventType: 'incident.created',
            category: 'incidents',
            severity: 'warning',
            targetId: incidentRef.key,
            message: `Incident ${incidentRef.key} created.`,
            metadata: { alertId: alert?.id || alertKey, playbookId: playbook.id },
        });

        return incidentRef.key;
    };

    const updateIncidentStatus = async (incidentId, newStatus, resolutionNotes = '') => {
        requirePermission('incidents.manage', ['Admin', 'Super Admin']);

        const incident = incidents.find((item) => item.id === incidentId || item.firebaseKey === incidentId);
        const key = incident?.firebaseKey || incidentId;
        const now = Math.floor(Date.now() / 1000);
        const resolved = String(newStatus || '').toLowerCase() === 'resolved';

        await update(ref(database, `incidents/${key}`), {
            status: newStatus,
            resolutionNotes: resolutionNotes || incident?.resolutionNotes || '',
            resolvedAt: resolved ? now : null,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await logActivity({
            type: 'Incident',
            message: `Incident ${incident?.id || key} status changed to ${newStatus}.`,
            metadata: { incidentId: incident?.id || key, previousStatus: incident?.status || null, newStatus },
        });

        await logAuditEvent({
            eventType: 'incident.status.updated',
            category: 'incidents',
            severity: resolved ? 'info' : 'warning',
            targetId: incident?.id || key,
            message: `Incident ${incident?.id || key} status changed to ${newStatus}.`,
            metadata: { previousStatus: incident?.status || null, newStatus },
        });
    };

    const addIncidentComment = async (incidentId, commentText) => {
        requirePermission('incidents.manage', ['Admin', 'Super Admin']);
        if (!String(commentText || '').trim()) return;

        const incident = incidents.find((item) => item.id === incidentId || item.firebaseKey === incidentId);
        if (!incident) return;

        const key = incident.firebaseKey || incidentId;
        const now = Math.floor(Date.now() / 1000);
        const newComment = {
            id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
            author: currentUser?.name || currentUser?.email || 'Admin',
            message: String(commentText).trim(),
            createdAt: now,
        };

        await update(ref(database, `incidents/${key}`), {
            comments: [...(incident.comments || []), newComment],
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await logActivity({
            type: 'Incident',
            message: `New comment added to incident ${incident.id || key}.`,
            metadata: { incidentId: incident.id || key, commentId: newComment.id },
        });

        await logAuditEvent({
            eventType: 'incident.comment.added',
            category: 'incidents',
            severity: 'info',
            targetId: incident.id || key,
            message: `New comment added to incident ${incident.id || key}.`,
            metadata: { commentId: newComment.id },
        });
    };

    const addMaintenanceTask = async (taskData) => {
        requirePermission('maintenance.manage', ['Admin', 'Super Admin']);
        const taskRef = push(ref(database, 'maintenance_tasks'));
        const now = Math.floor(Date.now() / 1000);

        await set(taskRef, {
            id: taskRef.key,
            deviceId: taskData.deviceId || 'N/A',
            deviceName: taskData.deviceName || taskData.deviceId || 'Unknown Device',
            taskType: taskData.taskType || 'Inspection',
            priority: taskData.priority || 'Medium',
            assignedTo: taskData.assignedTo || 'Unassigned',
            scheduledFor: toSecondsFromInput(taskData.scheduledFor),
            status: taskData.status || 'Scheduled',
            notes: taskData.notes || '',
            createdAt: now,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await logActivity({
            type: 'Maintenance',
            message: `Maintenance task created for ${taskData.deviceName || taskData.deviceId || 'device'}.`,
            metadata: { taskId: taskRef.key, taskType: taskData.taskType || 'Inspection' },
        });

        return taskRef.key;
    };

    const updateMaintenanceTask = async (taskId, updates) => {
        requirePermission('maintenance.manage', ['Admin', 'Super Admin']);
        const key = resolveFirebaseKey(maintenanceTasks, taskId);
        const now = Math.floor(Date.now() / 1000);
        const nextUpdates = { ...updates };

        if (updates?.scheduledFor !== undefined) {
            nextUpdates.scheduledFor = toSecondsFromInput(updates.scheduledFor);
        }

        await update(ref(database, `maintenance_tasks/${key}`), {
            ...nextUpdates,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await logActivity({
            type: 'Maintenance',
            message: `Maintenance task ${taskId} updated.`,
            metadata: { taskId, updates: nextUpdates },
        });
    };

    const updateMaintenanceStatus = async (taskId, newStatus) => {
        const now = Math.floor(Date.now() / 1000);
        await updateMaintenanceTask(taskId, {
            status: newStatus,
            completedAt: String(newStatus || '').toLowerCase() === 'completed' ? now : null,
        });
    };

    const sendSingleReportEmail = async (params) => {
        const { recipient, schedule, generatedAtLabel, reportRows, reportPdfData, alerts, supportTickets, activities, currentUser } = params;
        const now = Math.floor(Date.now() / 1000);
        await sendReportScheduleEmail({
            to_email: recipient,
            to_name: recipient,
            schedule_name: schedule?.name || 'Scheduled Report',
            report_frequency: schedule?.frequency || 'Weekly',
            report_format: schedule?.format || 'PDF',
            generated_at: generatedAtLabel,
            total_alerts: String(alerts.length || 0),
            total_tickets: String(supportTickets.length || 0),
            total_activities: String(activities.length || 0),
            report_rows_count: String(reportRows.length || 0),
            report_file_name: `ipredict-report-${now}.pdf`,
            report_pdf_data: reportPdfData,
            report_preview: reportRows
                .slice(0, 8)
                .map((item, index) => `${index + 1}. ${item.eventType} | ${item.source} | ${item.status} | ${item.dateTime}`)
                .join('\n'),
            app_name: 'iPredict Admin Dashboard',
            dashboard_url: globalThis.window === undefined ? '' : `${globalThis.window.location.origin}/reports`,
            generated_by: currentUser?.name || currentUser?.email || 'System',
        });
    };

    const executeReportSchedule = useCallback(async ({ schedule, scheduleId, source = 'manual' }) => {
        const recipients = normalizeRecipients(schedule?.recipients);
        if (recipients.length === 0) {
            throw new Error('No recipient emails are configured for this schedule.');
        }

        if (!hasReportEmailConfig()) {
            throw new Error(getReportEmailConfigIssue() || 'Report email delivery is not configured.');
        }

        const now = Math.floor(Date.now() / 1000);
        const generatedAtLabel = new Date(now * 1000).toLocaleString();
        const reportRows = buildReportRowsForEmail({ alerts, supportTickets, activities });
        let reportPdfData = '';

        if (String(schedule?.format || '').toLowerCase() === 'pdf') {
            try {
                reportPdfData = await buildReportPdfDataUri(reportRows, generatedAtLabel);
            } catch {
                reportPdfData = '';
            }
        }

        let delivered = 0;
        const failed = [];

        for (const recipient of recipients) {
            try {
                await sendSingleReportEmail({ recipient, schedule, generatedAtLabel, reportRows, reportPdfData, alerts, supportTickets, activities, currentUser });
                delivered += 1;
            } catch (error) {
                failed.push({ recipient, reason: error?.message || 'Email send failed' });
            }
        }

        await update(ref(database, `report_schedules/${scheduleId}`), {
            lastRunAt: now,
            nextRunAt: computeNextRunAtSeconds(schedule?.frequency, now),
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        const getActionLabel = (src) => {
            if (src === 'initial') return 'Initial report execution';
            if (src === 'auto') return 'Scheduled report executed automatically';
            return 'Scheduled report executed manually';
        };
        const actionLabel = getActionLabel(source);

        await logActivity({
            type: 'Report Schedule',
            message: `${actionLabel}: ${schedule?.name}. Delivered ${delivered}/${recipients.length} emails.`,
            status: failed.length > 0 ? 'warning' : 'success',
            metadata: {
                scheduleId,
                triggerSource: source,
                attemptedRecipients: recipients.length,
                deliveredRecipients: delivered,
                failedRecipients: failed,
            },
        });

        if (failed.length > 0) {
            const failedDetails = failed
                .slice(0, 3)
                .map((item) => `${item.recipient} (${item.reason})`)
                .join('; ');
            throw new Error(`Report email sent to ${delivered}/${recipients.length} recipients. Failed: ${failedDetails}`);
        }

        return { delivered, attempted: recipients.length };
    }, [alerts, supportTickets, activities, currentUser?.name, currentUser?.email, logActivity]);

    useEffect(() => {
        const runDueSchedulesPass = async () => {
            if (!hasReportEmailConfig()) return;

            const now = Math.floor(Date.now() / 1000);
            const dueSchedules = reportSchedules.filter((schedule) => {
                const key = schedule?.id || schedule?.firebaseKey;
                if (!key || reportScheduleInFlightRef.current.has(key)) return false;
                if (schedule?.enabled === false) return false;
                if (normalizeRecipients(schedule?.recipients).length === 0) return false;

                const nextRunAt = Number(schedule?.nextRunAt || 0);
                if (!nextRunAt) return false;

                return nextRunAt <= now;
            });

            if (dueSchedules.length === 0) return;

            for (const schedule of dueSchedules) {
                const key = schedule.id || schedule.firebaseKey;
                reportScheduleInFlightRef.current.add(key);

                try {
                    await executeReportSchedule({
                        schedule,
                        scheduleId: key,
                        source: 'auto',
                    });
                } catch (error) {
                    await logActivity({
                        type: 'Report Schedule',
                        status: 'warning',
                        message: `Auto run failed for ${schedule?.name || key}: ${error?.message || 'Unknown error'}`,
                        metadata: {
                            scheduleId: key,
                            triggerSource: 'auto',
                        },
                    });
                } finally {
                    reportScheduleInFlightRef.current.delete(key);
                }
            }
        };

        void runDueSchedulesPass();

        const intervalId = setInterval(() => {
            void runDueSchedulesPass();
        }, 60000);

        return () => clearInterval(intervalId);
    }, [reportSchedules, executeReportSchedule, logActivity]);

    const addReportSchedule = async (scheduleData) => {
        requirePermission('reports.manage', ['Admin', 'Super Admin']);
        const scheduleRef = push(ref(database, 'report_schedules'));
        const now = Math.floor(Date.now() / 1000);
        const frequency = scheduleData.frequency || 'Weekly';
        const recipients = normalizeRecipients(scheduleData.recipients);

        const schedulePayload = {
            id: scheduleRef.key,
            name: scheduleData.name || 'Scheduled report',
            frequency,
            format: scheduleData.format || 'PDF',
            recipients,
            enabled: scheduleData.enabled !== false,
            nextRunAt: computeNextRunAtSeconds(frequency, now),
            lastRunAt: null,
            createdAt: now,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        };

        await set(scheduleRef, schedulePayload);

        await logActivity({
            type: 'Report Schedule',
            message: `Report schedule created: ${scheduleData.name || scheduleRef.key}.`,
            metadata: { scheduleId: scheduleRef.key, frequency, format: scheduleData.format || 'PDF' },
        });

        let immediateRun = null;
        if (schedulePayload.enabled && recipients.length > 0 && hasReportEmailConfig()) {
            try {
                immediateRun = await executeReportSchedule({
                    schedule: schedulePayload,
                    scheduleId: scheduleRef.key,
                    source: 'initial',
                });
            } catch (error) {
                throw new Error(`Schedule was created, but first send failed: ${error?.message || 'Unknown error'}`);
            }
        }

        return {
            scheduleId: scheduleRef.key,
            immediateRun,
        };
    };

    const updateReportSchedule = async (scheduleId, updates) => {
        requirePermission('reports.manage', ['Admin', 'Super Admin']);
        const key = resolveFirebaseKey(reportSchedules, scheduleId);
        const now = Math.floor(Date.now() / 1000);
        const nextUpdates = { ...updates };

        if (updates?.recipients !== undefined) {
            nextUpdates.recipients = normalizeRecipients(updates.recipients);
        }

        if (updates?.frequency !== undefined && updates?.nextRunAt === undefined) {
            nextUpdates.nextRunAt = computeNextRunAtSeconds(updates.frequency, now);
        }

        await update(ref(database, `report_schedules/${key}`), {
            ...nextUpdates,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await logActivity({
            type: 'Report Schedule',
            message: `Report schedule ${scheduleId} updated.`,
            metadata: { scheduleId, updates: nextUpdates },
        });
    };

    const runReportScheduleNow = async (scheduleId) => {
        requirePermission('reports.manage', ['Admin', 'Super Admin']);
        const schedule = reportSchedules.find((item) => item.id === scheduleId || item.firebaseKey === scheduleId);
        if (!schedule) {
            throw new Error('Report schedule not found.');
        }

        return executeReportSchedule({
            schedule,
            scheduleId: schedule.id || schedule.firebaseKey,
            source: 'manual',
        });
    };

    const removeReportSchedule = async (scheduleId) => {
        requirePermission('reports.manage', ['Admin', 'Super Admin']);
        const key = resolveFirebaseKey(reportSchedules, scheduleId);
        const schedule = reportSchedules.find((item) => item.id === scheduleId || item.firebaseKey === scheduleId);

        await remove(ref(database, `report_schedules/${key}`));

        await logActivity({
            type: 'Report Schedule',
            message: `Report schedule removed: ${schedule?.name || scheduleId}.`,
            metadata: { scheduleId },
        });
    };

    const sendDeviceCommand = async ({ deviceId, command, payload = null }) => {
        requirePermission('commands.manage', ['Admin', 'Super Admin']);

        if (securityPolicy.allowDeviceCommands === false) {
            throw new Error('Device commands are currently disabled by system policy.');
        }

        const normalizedCommand = String(command || '').trim();
        const normalizedDeviceId = String(deviceId || '').trim();

        if (!normalizedDeviceId) {
            throw new Error('Device ID is required to send a command.');
        }

        if (!normalizedCommand) {
            throw new Error('Command payload is required.');
        }

        const commandRef = push(ref(database, 'commands'));
        const now = Math.floor(Date.now() / 1000);
        const actor = currentUserRef.current;

        await set(commandRef, {
            id: commandRef.key,
            deviceId: normalizedDeviceId,
            command: normalizedCommand,
            payload,
            status: 'queued',
            issuedBy: actor?.name || actor?.email || 'Admin',
            issuedByUid: actor?.uid || '',
            queuedAt: now,
            lifecycle: [{ status: 'queued', at: now }],
            createdAt: now,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await update(ref(database, `commands/${commandRef.key}`), {
            status: 'sent',
            sentAt: now,
            lifecycle: [
                { status: 'queued', at: now },
                { status: 'sent', at: now },
            ],
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await logActivity({
            type: 'Command Lifecycle',
            message: `Command ${commandRef.key} sent to device ${normalizedDeviceId}.`,
            metadata: { commandId: commandRef.key, deviceId: normalizedDeviceId, command: normalizedCommand },
        });

        await logAuditEvent({
            eventType: 'command.sent',
            category: 'commands',
            severity: 'info',
            targetId: commandRef.key,
            message: `Command ${commandRef.key} sent to ${normalizedDeviceId}.`,
            metadata: { deviceId: normalizedDeviceId, command: normalizedCommand },
        });

        return commandRef.key;
    };

    const acknowledgeDeviceCommand = async (commandId, response = null) => {
        requirePermission('commands.manage', ['Admin', 'Super Admin']);

        const command = commands.find((item) => item.id === commandId || item.firebaseKey === commandId);
        const key = command?.firebaseKey || commandId;
        const now = Math.floor(Date.now() / 1000);

        const lifecycle = Array.isArray(command?.lifecycle) ? [...command.lifecycle] : [];
        lifecycle.push({ status: 'acknowledged', at: now });

        await update(ref(database, `commands/${key}`), {
            status: 'acknowledged',
            acknowledgedAt: now,
            response,
            lifecycle,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });
    };

    const failDeviceCommand = async (commandId, reason = 'Command execution failed') => {
        requirePermission('commands.manage', ['Admin', 'Super Admin']);

        const command = commands.find((item) => item.id === commandId || item.firebaseKey === commandId);
        const key = command?.firebaseKey || commandId;
        const now = Math.floor(Date.now() / 1000);

        const lifecycle = Array.isArray(command?.lifecycle) ? [...command.lifecycle] : [];
        lifecycle.push({ status: 'failed', at: now, reason });

        await update(ref(database, `commands/${key}`), {
            status: 'failed',
            failedAt: now,
            failureReason: String(reason || 'Command execution failed'),
            lifecycle,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });
    };

    const applyIncidentPlaybook = async (incidentId, playbookId) => {
        requirePermission('incidents.manage', ['Admin', 'Super Admin']);

        const incident = incidents.find((item) => item.id === incidentId || item.firebaseKey === incidentId);
        const key = incident?.firebaseKey || incidentId;
        const playbook = INCIDENT_PLAYBOOKS[playbookId] || INCIDENT_PLAYBOOKS.generic;
        const now = Math.floor(Date.now() / 1000);

        await update(ref(database, `incidents/${key}`), {
            playbookId: playbook.id,
            playbookTitle: playbook.title,
            playbookSteps: playbook.steps,
            updatedAt: now,
            _syncOrigin: 'web',
            updatedBy: 'web',
        });

        await logActivity({
            type: 'Incident',
            message: `Playbook ${playbook.title} applied to incident ${incident?.id || key}.`,
            metadata: { incidentId: incident?.id || key, playbookId: playbook.id },
        });
    };

    const contextValue = useMemo(() => ({
        users: usersWithCounts,
        devices: devicesWithHealth,
        sensors,
        alerts,
        supportTickets,
        commands,
        auditLogs,
        activities,
        incidents,
        maintenanceTasks,
        reportSchedules,
        notificationReads,
        settings,
        incidentPlaybooks: Object.values(INCIDENT_PLAYBOOKS),
        loading,
        hasPermission,
        addUser,
        updateUser,
        removeUser,
        addDevice,
        updateDevice,
        removeDevice,
        addSensor,
        updateSensor,
        updateAlertStatus,
        isNotificationRead,
        markNotificationRead,
        markNotificationsRead,
        createAdmin,
        addSupportTicket,
        updateSupportTicketStatus,
        removeSupportTicket,
        createIncidentFromAlert,
        updateIncidentStatus,
        addIncidentComment,
        applyIncidentPlaybook,
        addMaintenanceTask,
        updateMaintenanceTask,
        updateMaintenanceStatus,
        addReportSchedule,
        updateReportSchedule,
        runReportScheduleNow,
        removeReportSchedule,
        sendDeviceCommand,
        acknowledgeDeviceCommand,
        failDeviceCommand,
        logActivity,
        logAuditEvent,
    }), [
        usersWithCounts, devicesWithHealth, sensors, alerts, supportTickets, commands,
        auditLogs, activities, incidents, maintenanceTasks, reportSchedules,
        notificationReads, settings, loading, hasPermission,
        addUser, updateUser, removeUser, addDevice, updateDevice, removeDevice,
        addSensor, updateSensor, updateAlertStatus, isNotificationRead,
        markNotificationRead, markNotificationsRead, createAdmin, addSupportTicket,
        updateSupportTicketStatus, removeSupportTicket, createIncidentFromAlert,
        updateIncidentStatus, addIncidentComment, applyIncidentPlaybook,
        addMaintenanceTask, updateMaintenanceTask, updateMaintenanceStatus,
        addReportSchedule, updateReportSchedule, runReportScheduleNow,
        removeReportSchedule, sendDeviceCommand, acknowledgeDeviceCommand,
        failDeviceCommand, logActivity, logAuditEvent
    ]);

    return (
        <DataContext.Provider value={contextValue}>
            {!loading && children}
        </DataContext.Provider>
    );
};

DataProvider.propTypes = {
    children: PropTypes.node.isRequired,
};
