 
import React, { useEffect, useState, useRef, useMemo } from 'react';
import { database } from '../../firebase';
import { ref, onValue, set, query, orderByChild, limitToLast } from 'firebase/database';
import {
  Thermometer, Droplets, Volume2, Activity, TrendingUp, TrendingDown,
  Download, ArrowUp, ArrowRight, UserPlus, Smartphone, Link2, Bell,
  FileText, BarChart3, ClipboardList, Settings, User, AlertTriangle,
  Cpu, Shield, Server, Zap
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../../context/DataContext';
import DashboardMap from './DashboardMap';
import './Dashboard.css';
import SystemActivityChart from './SystemActivityChart';
import { exportElementAsImage, exportElementAsPdf } from '../../utils/visualExport';

const SYSTEM_MODE_META = {
  Demo: {
    label: 'Demo Mode',
    tone: 'banner-warning',
    message: 'Simulated data is active. Connect live sensors to reflect production values.',
  },
  Live: {
    label: 'Live Mode',
    tone: 'banner-live',
    message: 'Real-time sensor data is flowing through the dashboard.',
  },
  Maintenance: {
    label: 'Maintenance Mode',
    tone: 'banner-critical',
    message: 'Monitoring is limited while maintenance mode is enabled.',
  },
};

// 🚨 Smart Alert Thresholds لكل السينسورات
const THRESHOLDS = {
  temperature: { max: 40,  unit: '°C',   label: 'Temperature', icon: '🌡️' },
  humidity:    { max: 85,  unit: '%',    label: 'Humidity',    icon: '💧' },
  sound:       { max: 80,  unit: ' dB',  label: 'Sound Level', icon: '🔊' },
  vibration:   { max: 15,  unit: ' m/s²',label: 'Vibration',   icon: '📳' },
};

function Dashboard() {
  const navigate = useNavigate();
  const { settings, devices = [], sensors = [], updateDevice } = useData() || {};
  const systemSettings = settings?.system || settings || {};

  const parseNumber = (value) => {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
    const match = (/-?\d+(?:\.\d+)?/).exec(String(value ?? ''));
    return match ? Number(match[0]) : Number.NaN;
  };

  const toUnixSeconds = (value) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) return 0;
    return numeric > 1e12 ? Math.floor(numeric / 1000) : Math.floor(numeric);
  };

  const toEpochMs = (value) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) return 0;
    return numeric > 1e12 ? numeric : numeric * 1000;
  };

  const extractSensorSnapshot = (raw) => {
    const fallback = {
      temperature: '--',
      humidity: '--',
      sound: '--',
      vibration: '--',
      gas: '--',
      timestamp: null,
    };

    if (!raw || typeof raw !== 'object') {
      return fallback;
    }

    if ('temperature' in raw || 'humidity' in raw || 'sound' in raw || 'vibration' in raw || 'gas' in raw) {
      return {
        temperature: raw.temperature ?? '--',
        humidity: raw.humidity ?? '--',
        sound: raw.sound ?? '--',
        vibration: raw.vibration ?? '--',
        gas: raw.gas ?? '--',
        timestamp: toUnixSeconds(raw.timestamp) || Math.floor(Date.now() / 1000),
      };
    }

    const next = { ...fallback };
    let latestTimestamp = 0;

    Object.values(raw).forEach((sensor) => {
      if (!sensor || typeof sensor !== 'object') return;

      const type = String(sensor.type || sensor.name || '').toLowerCase();
      const value = parseNumber(sensor.value ?? sensor.reading);
      if (Number.isNaN(value)) return;

      const sensorTs = toUnixSeconds(sensor.lastUpdate || sensor.timestamp || sensor.updatedAt || sensor.updated || 0);
      latestTimestamp = Math.max(latestTimestamp, sensorTs);

      if (type.includes('temp')) next.temperature = value;
      else if (type.includes('humid')) next.humidity = value;
      else if (type.includes('sound')) next.sound = value;
      else if (type.includes('vibration') || type.includes('vib')) next.vibration = value;
      else if (type.includes('gas')) next.gas = value;
    });

    next.timestamp = latestTimestamp || Math.floor(Date.now() / 1000);
    return next;
  };

  // 🔥 STATE للبيانات من Firebase
  const [sensorData, setSensorData] = useState({
    temperature: '--',
    humidity: '--',
    sound: '--',
    vibration: '--',
    gas: '--',
    timestamp: null
  });

  const [lastUpdate, setLastUpdate] = useState('Connecting...');
  const [isConnected, setIsConnected] = useState(false);

  // 🔥 STATE للتنبيهات
  const [alerts, setAlerts] = useState([]);
  const [showAlertBanner, setShowAlertBanner] = useState(false);
  const [alertBannerMessage, setAlertBannerMessage] = useState('');
  const [alertBannerSeverity, setAlertBannerSeverity] = useState('Warning');
  const lastAlertTimesRef = useRef({}); // per-sensor cooldown
  const lastHistoryWriteRef = useRef(0); // guard against write loop
  const dashboardExportRef = useRef(null);
  const [exportingSnapshot, setExportingSnapshot] = useState('');

  // 🔥 STATE للأنشطة الحية
  const [activities, setActivities] = useState([]);

  const TEMP_THRESHOLD = THRESHOLDS.temperature.max;

  // 🔥 استقبال البيانات لايف من Firebase + حفظ في sensor_history
  useEffect(() => {
    const sensorsRef = ref(database, 'sensors');
    
    const unsubscribe = onValue(sensorsRef, (snapshot) => {
      const data = snapshot.val();
      
      if (data) {
        const nextSnapshot = extractSensorSnapshot(data);
        setSensorData(nextSnapshot);

        setIsConnected(true);

        // حساب الوقت منذ آخر تحديث
        const now = Date.now() / 1000;
        const diff = now - (nextSnapshot.timestamp || now);
        
        if (diff < 5) setLastUpdate('just now');
        else if (diff < 60) setLastUpdate(`${Math.floor(diff)} sec ago`);
        else if (diff < 3600) setLastUpdate(`${Math.floor(diff / 60)} min ago`);
        else setLastUpdate(`${Math.floor(diff / 3600)} hr ago`);

        // 📊 حفظ قراءة في sensor_history مرة كل 60 ثانية فقط (يمنع write loop)
        const nowSec = Math.floor(Date.now() / 1000);
        if (nowSec - lastHistoryWriteRef.current >= 60) {
          lastHistoryWriteRef.current = nowSec;
          const historyRef = ref(database, `sensor_history/${nowSec}`);
          set(historyRef, {
            temperature: nextSnapshot.temperature ?? null,
            humidity:    nextSnapshot.humidity    ?? null,
            sound:       nextSnapshot.sound       ?? null,
            vibration:   nextSnapshot.vibration   ?? null,
            gas:         nextSnapshot.gas         ?? null,
            timestamp:   nowSec,
          }).catch(() => {}); // silent fail
        }

      } else {
        setIsConnected(false);
        setLastUpdate('No data');
      }
    }, () => {
      setIsConnected(false);
      setLastUpdate('Connection failed');
    });

    return () => unsubscribe();
  }, []);

  const liveSensorAlerts = useMemo(() => {
    const now = Math.floor(Date.now() / 1000);
    const generated = [];

    Object.entries(THRESHOLDS).forEach(([key, cfg]) => {
      const value = parseNumber(sensorData[key]);
      if (Number.isNaN(value) || value <= cfg.max) return;

      const severity = value > cfg.max * 1.3 ? 'Critical' : 'Warning';
      generated.push({
        firebaseKey: `live-${key}`,
        id: `LIVE-${key.toUpperCase()}`,
        device: `${cfg.label} Sensor`,
        message: `${cfg.icon} High ${cfg.label}! Current: ${value}${cfg.unit} (Threshold: ${cfg.max}${cfg.unit})`,
        severity,
        status: 'Active',
        // Generated live alerts should reflect the latest reading time in UI ordering.
        createdAt: now,
      });
    });

    return generated;
  }, [sensorData.temperature, sensorData.humidity, sensorData.sound, sensorData.vibration, sensorData.timestamp]);

  const mergedRecentAlerts = useMemo(() => {
    const now = Math.floor(Date.now() / 1000);
    const fromRealtimeSensors = (Array.isArray(sensors) ? sensors : []).flatMap((sensor) => {
      const type = String(sensor?.type || '').toLowerCase();
      let key = '';
      if (type.includes('temp')) key = 'temperature';
      else if (type.includes('humid')) key = 'humidity';
      else if (type.includes('sound')) key = 'sound';
      else if (type.includes('vibration') || type.includes('vib')) key = 'vibration';
      if (!key || !THRESHOLDS[key]) return [];

      const value = parseNumber(sensor?.rawValue ?? sensor?.value ?? sensor?.reading);
      if (Number.isNaN(value) || value <= THRESHOLDS[key].max) return [];

      const threshold = THRESHOLDS[key];
      const severity = value > threshold.max * 1.3 ? 'Critical' : 'Warning';
      const createdAt = now;

      return [{
        firebaseKey: `sensor-live-${sensor?.id || key}`,
        id: `SENSOR-${String(sensor?.id || key).toUpperCase()}`,
        device: sensor?.deviceName || sensor?.name || `${threshold.label} Sensor`,
        message: `${threshold.icon} High ${threshold.label}! Current: ${value}${threshold.unit} (Threshold: ${threshold.max}${threshold.unit})`,
        severity,
        status: 'Active',
        createdAt,
      }];
    });

    const allAlerts = [...liveSensorAlerts, ...fromRealtimeSensors, ...alerts];
    const uniqueById = new Map();

    allAlerts.forEach((alert) => {
      const key = String(alert?.firebaseKey || alert?.id || '').trim();
      if (!key) return;
      if (!uniqueById.has(key)) {
        uniqueById.set(key, alert);
      }
    });

    return Array.from(uniqueById.values())
      .sort((a, b) => toEpochMs(b?.createdAt || b?.timestamp || 0) - toEpochMs(a?.createdAt || a?.timestamp || 0))
      .slice(0, 10);
  }, [alerts, liveSensorAlerts, sensors]);

  // 🚨 Smart Alerts — مراقبة كل السينسورات
  useEffect(() => {
    const now = Date.now();
    const COOLDOWN = 60000; // 60 ثانية بين كل تنبيه لنفس السينسور

    const sensorValues = {
      temperature: Number.parseFloat(sensorData.temperature),
      humidity:    Number.parseFloat(sensorData.humidity),
      sound:       Number.parseFloat(sensorData.sound),
      vibration:   Number.parseFloat(sensorData.vibration),
    };

    let bannerMsg = null;
    let bannerSev = 'Warning';

    Object.entries(THRESHOLDS).forEach(([key, cfg]) => {
      const val = sensorValues[key];
      if (Number.isNaN(val)) return;

      const lastTime = lastAlertTimesRef.current[key] || 0;
      if (val > cfg.max && (now - lastTime > COOLDOWN)) {
        lastAlertTimesRef.current[key] = now;
        const severity = val > cfg.max * 1.3 ? 'Critical' : 'Warning';

        bannerMsg = `${cfg.icon} ${cfg.label}: ${val}${cfg.unit} — تجاوز الحد الأقصى ${cfg.max}${cfg.unit}!`;
        bannerSev = severity;
      }
    });

    if (bannerMsg) {
      setShowAlertBanner(true);
      setAlertBannerMessage(bannerMsg);
      setAlertBannerSeverity(bannerSev);
      setTimeout(() => setShowAlertBanner(false), 10000);
    }
   
  }, [sensorData.temperature, sensorData.humidity, sensorData.sound, sensorData.vibration]);

  // 🔥 استقبال التنبيهات من Firebase لايف (بدون index)
  useEffect(() => {
    const alertsRef = ref(database, 'alerts');

    const unsubAlerts = onValue(alertsRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const alertsList = Object.entries(data)
          .map(([key, val]) => ({ ...val, firebaseKey: key }))
          .sort((a, b) => toEpochMs(b.createdAt || b.timestamp || b.updatedAt) - toEpochMs(a.createdAt || a.timestamp || a.updatedAt))
          .slice(0, 10); // آخر 10 تنبيهات
        setAlerts(alertsList);
      } else {
        setAlerts([]);
      }
    }, (err) => {
      setAlerts([]);
    });

    return () => unsubAlerts();
  }, []);

  // 🔥 استقبال الأنشطة من Firebase لايف
  useEffect(() => {
    const activitiesRef = ref(database, 'activities');
    const activitiesQuery = query(activitiesRef, orderByChild('timestamp'), limitToLast(6));

    const unsubActivities = onValue(activitiesQuery, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const activitiesList = Object.entries(data)
          .map(([key, val]) => ({
            ...val,
            id: key,
            timestamp: val.timestamp || Date.now()
          }))
          .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        setActivities(activitiesList);
      } else {
        setActivities([]);
      }
    }, () => {
      setActivities([]);
    });

    return () => unsubActivities();
  }, []);

  // دالة لحساب الوقت النسبي
  const getTimeAgo = (timestamp) => {
    const normalizedMs = toEpochMs(timestamp);
    if (!normalizedMs) return 'Unknown';
    const diff = Math.max(0, (Date.now() - normalizedMs) / 1000);
    if (diff < 60) return `${Math.floor(diff)} sec ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
    return `${Math.floor(diff / 86400)} days ago`;
  };

  // دالة للملاحة بناءً على نوع النشاط
  const navigateByActivityType = (activity) => {
    if (!activity) return;
    const type = activity.type?.toLowerCase() || '';
    if (type.includes('user')) navigate('/users');
    else if (type.includes('alert')) navigate('/alerts');
    else if (type.includes('device') || type.includes('calibration')) navigate('/devices');
    else if (type.includes('security')) navigate('/security');
    else if (type.includes('analytics') || type.includes('system')) navigate('/analytics');
    else if (type.includes('automation')) navigate('/devices');
  };

  const handleSnapshotExport = async (format) => {
    if (exportingSnapshot) return;

    setExportingSnapshot(format);
    try {
      if (format === 'png') {
        await exportElementAsImage({
          element: dashboardExportRef.current,
          baseName: 'dashboard-overview',
        });
      } else {
        await exportElementAsPdf({
          element: dashboardExportRef.current,
          baseName: 'dashboard-overview',
        });
      }
    } catch {
      // export failed silently
    } finally {
      setExportingSnapshot('');
    }
  };

  const handleDeviceMove = async (deviceId, left, top) => {
    if (!updateDevice || !deviceId) return false;

    try {
      await updateDevice(deviceId, {
        mapX: Math.round(Number(left)),
        mapY: Math.round(Number(top)),
      });
      return true;
    } catch {
      return false;
    }
  };

  return (
    <div className="dashboard-container" ref={dashboardExportRef}>
      {/* 🚨 Smart Alert Banner */}
      {showAlertBanner && (
        <div
          className={`smart-alert-banner ${alertBannerSeverity === 'Critical' ? 'banner-critical' : 'banner-warning'}`}
        >
          <div className="alert-banner-content">
            <AlertTriangle size={20} />
            <span className="alert-banner-text">{alertBannerMessage}</span>
          </div>
          <button className="alert-banner-close" onClick={() => setShowAlertBanner(false)}>
            ✕
          </button>
        </div>
      )}

      {systemSettings?.systemMode && SYSTEM_MODE_META[systemSettings.systemMode] && (
        <div className={`smart-alert-banner ${SYSTEM_MODE_META[systemSettings.systemMode].tone}`}>
          <div className="alert-banner-content">
            <Settings size={20} />
            <span className="alert-banner-text">
              {SYSTEM_MODE_META[systemSettings.systemMode].label}: {SYSTEM_MODE_META[systemSettings.systemMode].message}
            </span>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="dashboard-header">
        <div className="dashboard-title-section">
          <h1 className="dashboard-title">System Overview</h1>
          <p className="dashboard-subtitle">Real-time monitoring and analytics dashboard</p>
        </div>
        <div className="dashboard-header-actions">
          <div className="dashboard-status-badge">
            <div 
              className="status-indicator"
              style={{ 
                backgroundColor: isConnected ? '#10b981' : '#ef4444'
              }}
            ></div>
            {/* 🔥 وقت التحديث الحي */}
            <p className="status-text">Last updated: {lastUpdate}</p>
          </div>
          <button className="dashboard-export-btn" onClick={() => navigate('/reports')}>
            <Download size={16} />
            <span>Export Report</span>
          </button>
          <button
            className="dashboard-export-btn"
            onClick={() => handleSnapshotExport('png')}
            disabled={Boolean(exportingSnapshot)}
            style={{ opacity: exportingSnapshot ? 0.7 : 1 }}
          >
            <Download size={16} />
            <span>{exportingSnapshot === 'png' ? 'Exporting PNG...' : 'Export PNG'}</span>
          </button>
          <button
            className="dashboard-export-btn"
            onClick={() => handleSnapshotExport('pdf')}
            disabled={Boolean(exportingSnapshot)}
            style={{ opacity: exportingSnapshot ? 0.7 : 1 }}
          >
            <FileText size={16} />
            <span>{exportingSnapshot === 'pdf' ? 'Exporting PDF...' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {/* Stats Cards - 🔥 مع البيانات الحية */}
      <div className="dashboard-stats-grid">
        {/* 🌡️ Temperature Card */}
        <div className={`dashboard-stat-card ${
          (() => {
            const temp = Number.parseFloat(sensorData.temperature);
            if (temp > TEMP_THRESHOLD) return 'stat-card-danger';
            if (temp > 30) return 'stat-card-warning';
            return '';
          })()
        }`}>
          <div className="stat-card-header">
            <div className="stat-icon-wrapper" style={(() => {
              const temp = Number.parseFloat(sensorData.temperature);
              const bg = temp > TEMP_THRESHOLD
                ? 'linear-gradient(130.57deg, rgba(239, 68, 68, 0.15) 0%, rgba(220, 38, 38, 0.05) 100%)'
                : temp > 30
                ? 'linear-gradient(130.57deg, rgba(249, 115, 22, 0.15) 0%, rgba(234, 88, 12, 0.05) 100%)'
                : 'linear-gradient(130.57deg, rgba(41, 98, 255, 0.1) 0%, rgba(30, 77, 216, 0.05) 100%)';
              return { background: bg };
            })()}>
              <Thermometer
                size={20}
                color={(() => {
                  const temp = Number.parseFloat(sensorData.temperature);
                  if (temp > TEMP_THRESHOLD) return '#ef4444';
                  if (temp > 30) return '#f97316';
                  return '#2962ff';
                })()}
              />
            </div>
            <p className="stat-label">Temperature</p>
          </div>
          <div className="stat-card-footer">
            <h2
              className="stat-value"
              style={(() => {
                const temp = Number.parseFloat(sensorData.temperature);
                const color = temp > TEMP_THRESHOLD ? '#ef4444' : temp > 30 ? '#f97316' : undefined;
                return { color };
              })()}
            >
              {sensorData.temperature}°C
            </h2>
            <div className="stat-change">
              {(() => {
                const temp = Number.parseFloat(sensorData.temperature);
                if (temp > TEMP_THRESHOLD) return (
                  <>
                    <AlertTriangle size={14} color="#ef4444" />
                    <p className="stat-change-text" style={{ color: '#ef4444' }}>🔥 Overheating!</p>
                  </>
                );
                if (temp > 30) return (
                  <>
                    <AlertTriangle size={14} color="#f97316" />
                    <p className="stat-change-text" style={{ color: '#f97316' }}>⚠️ High</p>
                  </>
                );
                return (
                  <>
                    <TrendingUp size={14} color="#10b981" />
                    <p className="stat-change-text stat-change-positive">Normal</p>
                  </>
                );
              })()}
            </div>
          </div>
        </div>

        {/* 💧 Humidity Card */}
        <div className="dashboard-stat-card">
          <div className="stat-card-header">
            <div className="stat-icon-wrapper" style={{ background: 'linear-gradient(132.04deg, rgba(41, 98, 255, 0.1) 0%, rgba(30, 77, 216, 0.05) 100%)' }}>
              <Droplets size={20} color="#2962ff" />
            </div>
            <p className="stat-label">Humidity</p>
          </div>
          <div className="stat-card-footer">
            <h2 className="stat-value">{sensorData.humidity}%</h2>
            <div className="stat-change">
              <TrendingUp size={14} color="#10b981" />
              <p className="stat-change-text stat-change-positive">Normal</p>
            </div>
          </div>
        </div>

        {/* 🔊 Sound Card */}
        <div className="dashboard-stat-card">
          <div className="stat-card-header">
            <div className="stat-icon-wrapper" style={{ background: 'linear-gradient(129.60deg, rgba(41, 98, 255, 0.1) 0%, rgba(30, 77, 216, 0.05) 100%)' }}>
              <Volume2 size={20} color="#2962ff" />
            </div>
            <p className="stat-label">Sound Level</p>
          </div>
          <div className="stat-card-footer">
            <h2 className="stat-value">{sensorData.sound} dB</h2>
            <div className="stat-change">
              <TrendingUp size={14} color="#10b981" />
              <p className="stat-change-text stat-change-positive">Quiet</p>
            </div>
          </div>
        </div>

        {/* 📳 Vibration Card */}
        <div className="dashboard-stat-card">
          <div className="stat-card-header">
            <div className="stat-icon-wrapper" style={{ background: 'linear-gradient(130.58deg, rgba(41, 98, 255, 0.1) 0%, rgba(30, 77, 216, 0.05) 100%)' }}>
              <Activity size={20} color="#2962ff" />
            </div>
            <p className="stat-label">Vibration</p>
          </div>
          <div className="stat-card-footer">
            <h2 className="stat-value">{sensorData.vibration} m/s²</h2>
            <div className="stat-change">
              <TrendingDown size={14} color="#10b981" />
              <p className="stat-change-text stat-change-positive">Stable</p>
            </div>
          </div>
        </div>
      </div>

      {/* System Activity Chart */}
      <div className="dashboard-chart-card">
        <div className="chart-header">
          <div className="chart-title-section">
            <h2 className="chart-title">System Activity</h2>
            <p className="chart-subtitle">Real-time device and sensor monitoring</p>
          </div>
          <div className="chart-stats">
            <ArrowUp size={14} color="#10b981" />
            <p className="chart-percentage">
              {sensors.length > 0 ? `${sensors.filter(s => s.status === 'Active' || s.rawValue !== undefined).length} active` : 'Live'}
            </p>
            <p className="chart-period">sensors online</p>
          </div>
        </div>
        <div className="chart-container">
          <SystemActivityChart />
        </div>
      </div>

      <div className="dashboard-chart-card">
        <div className="chart-header">
          <div className="chart-title-section">
            <h2 className="chart-title">Live Device Layout</h2>
            <p className="chart-subtitle">Device positions from Firebase map coordinates when available.</p>
          </div>
        </div>
        <div className="chart-container">
          <DashboardMap devices={devices} onDeviceMove={handleDeviceMove} />
        </div>
      </div>
      {/* Recent Alerts Table */}
      <div className="dashboard-alerts-card">
        <div className="alerts-header">
          <div className="alerts-title-section">
            <h2 className="alerts-title">Recent Alerts</h2>
            <p className="alerts-subtitle">Latest system notifications and warnings</p>
          </div>
          <button className="view-all-btn" onClick={() => navigate('/alerts')}>
            <span>View All</span>
            <ArrowRight size={14} />
          </button>
        </div>
        <table className="alerts-table">
          <thead>
            <tr>
              <th>Alert ID</th>
              <th>Message</th>
              <th>Device</th>
              <th>Severity</th>
              <th>Time</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {mergedRecentAlerts.length > 0 ? (
              mergedRecentAlerts.map((alert) => {
                // دعم الحقول القديمة والجديدة
                const deviceName = alert.device || alert.deviceName || alert.sensorType || 'System';
                const alertId    = alert.id || alert.firebaseKey || '—';
                const message    = alert.message || alert.triggerReason || alert.reason || 'System alert';
                const severity   = alert.severity || 'Info';
                const status     = alert.status || 'Active';
                const timeAgo    = getTimeAgo(alert.createdAt || alert.timestamp || alert.triggeredAt);

                return (
                  <tr key={alert.firebaseKey || alertId} className={severity === 'Critical' ? 'alert-row-critical' : ''}>
                    <td><span className="alert-id" title={alertId}>{alertId.length > 20 ? alertId.slice(0, 20) + '…' : alertId}</span></td>
                    <td><span className="alert-message">{message}</span></td>
                    <td><span className="alert-device">{deviceName}</span></td>
                    <td>
                      <span className={`alert-severity-badge severity-${severity.toLowerCase()}`}>
                        {severity}
                      </span>
                    </td>
                    <td><span className="alert-time">{timeAgo}</span></td>
                    <td>
                      <span className={`alert-status-badge status-${status.toLowerCase()}`}>
                        {status}
                      </span>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', padding: '24px', color: '#6b7280' }}>
                  ✅ No alerts — All systems running normally
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Quick Actions */}
      <div className="dashboard-actions-card">
        <div className="actions-header">
          <h2 className="actions-title">Quick Actions</h2>
          <p className="actions-subtitle">Frequently used administrative tasks</p>
        </div>
        <div className="actions-grid">
          <button className="action-button" onClick={() => navigate('/users')}>
            <div className="action-icon-wrapper">
              <UserPlus size={18} color="#2962ff" />
            </div>
            <div className="action-content">
              <p className="action-title">Add User</p>
              <p className="action-description">Create new admin</p>
            </div>
          </button>
          <button className="action-button" onClick={() => navigate('/devices')}>
            <div className="action-icon-wrapper">
              <Smartphone size={18} color="#2962ff" />
            </div>
            <div className="action-content">
              <p className="action-title">Register Device</p>
              <p className="action-description">Add new device</p>
            </div>
          </button>
          <button className="action-button" onClick={() => navigate('/devices')}>
            <div className="action-icon-wrapper">
              <Link2 size={18} color="#2962ff" />
            </div>
            <div className="action-content">
              <p className="action-title">Assign Device</p>
              <p className="action-description">Link to user</p>
            </div>
          </button>
          
          <button className="action-button" onClick={() => navigate('/alerts')}>
            <div className="action-icon-wrapper">
              <Bell size={18} color="#2962ff" />
            </div>
            <div className="action-content">
              <p className="action-title">Manage Alerts</p>
              <p className="action-description">Configure rules</p>
            </div>
          </button>
          <button className="action-button" onClick={() => navigate('/reports')}>
            <div className="action-icon-wrapper">
              <FileText size={18} color="#2962ff" />
            </div>
            <div className="action-content">
              <p className="action-title">System Logs</p>
              <p className="action-description">View activity</p>
            </div>
          </button>
          <button className="action-button" onClick={() => navigate('/analytics')}>
            <div className="action-icon-wrapper">
              <BarChart3 size={18} color="#2962ff" />
            </div>
            <div className="action-content">
              <p className="action-title">Analytics</p>
              <p className="action-description">View insights</p>
            </div>
          </button>
          <button className="action-button" onClick={() => navigate('/reports')}>
            <div className="action-icon-wrapper">
              <ClipboardList size={18} color="#2962ff" />
            </div>
            <div className="action-content">
              <p className="action-title">Reports</p>
              <p className="action-description">Generate report</p>
            </div>
          </button>
          <button className="action-button" onClick={() => navigate('/settings')}>
            <div className="action-icon-wrapper">
              <Settings size={18} color="#2962ff" />
            </div>
            <div className="action-content">
              <p className="action-title">Settings</p>
              <p className="action-description">Configure system</p>
            </div>
          </button>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="dashboard-activity-card">
        <div className="activity-header">
          <h2 className="activity-title">Recent Activity</h2>
          <p className="activity-subtitle">Latest actions and system events</p>
        </div>
        <div className="activity-list">
          {activities.length > 0 ? (
            activities.map((activity) => {
              const getIconColor = (type) => {
                const t = type?.toLowerCase() || '';
                if (t.includes('user')) return { bg: '#eff6ff', color: '#2962ff', icon: User };
                if (t.includes('alert')) return { bg: '#fff7ed', color: '#f97316', icon: AlertTriangle };
                if (t.includes('device') || t.includes('calibration')) return { bg: '#f0fdf4', color: '#10b981', icon: Cpu };
                if (t.includes('security')) return { bg: '#faf5ff', color: '#9810fa', icon: Shield };
                if (t.includes('analytics') || t.includes('system')) return { bg: '#eef2ff', color: '#4f46e5', icon: Server };
                if (t.includes('automation')) return { bg: '#ecfeff', color: '#06b6d4', icon: Zap };
                return { bg: '#eff6ff', color: '#2962ff', icon: Activity };
              };
              const iconData = getIconColor(activity.type);
              const IconComponent = iconData.icon;
              return (
                <button
                  key={activity.id}
                  className="activity-item"
                  onClick={() => navigateByActivityType(activity)}
                >
                  <div className="activity-icon-wrapper" style={{ background: iconData.bg }}>
                    <IconComponent size={16} color={iconData.color} />
                  </div>
                  <div className="activity-content">
                    <p className="activity-message">{activity.message}</p>
                    <p className="activity-meta">{activity.type} • {getTimeAgo(activity.timestamp)}</p>
                  </div>
                </button>
              );
            })
          ) : (
            <div style={{ textAlign: 'center', padding: '1.5rem', color: '#6b7280' }}>
              <p>No recent activities</p>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="dashboard-footer">
        <div className="footer-left">
          <p className="footer-version">iPredict Admin v1.0</p>
          <div className="footer-separator"></div>
          <p className="footer-copyright">© 2025 iPredict. All rights reserved.</p>
        </div>
        {/* 🔥 الوقت الحي */}
        <p className="footer-timestamp">
          Last updated: {sensorData.timestamp 
            ? new Date(sensorData.timestamp * 1000).toLocaleTimeString() 
            : '--:--:--'}
        </p>
      </div>
    </div>
  );
}

export default Dashboard;