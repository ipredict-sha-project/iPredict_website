import React, { useEffect, useState, useRef, useMemo } from 'react';
import { Bar } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  TimeScale,
  Tooltip,
  Legend
} from 'chart.js';
import 'chartjs-adapter-date-fns';
import { database } from '../../firebase';
import { ref, onValue, query, orderByChild, limitToLast } from 'firebase/database';
import { useTheme } from '../../context/ThemeContext';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  TimeScale,
  Tooltip,
  Legend
);

const MAX_DATA_POINTS = 20;

function SystemActivityChart() {
  const { theme } = useTheme();

  const colors = useMemo(() => ({
    text:          theme === 'dark' ? '#e5e7eb' : '#374151',
    textSecondary: theme === 'dark' ? '#9ca3af' : '#6b7280',
    border:        theme === 'dark' ? '#374151' : '#e2e8f0',
    grid:          theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
    background:    theme === 'dark' ? '#1e293b' : '#f8fafc',
  }), [theme]);

  const bufferRef = useRef({ labels: [], temperature: [], humidity: [], sound: [], vibration: [] });
  const lastTimestampRef = useRef(null);

  const [chartData, setChartData] = useState({
    labels: [],
    datasets: [
      {
        label: 'Temperature (°C)',
        data: [],
        backgroundColor: 'rgba(255, 107, 107, 0.85)',
        borderColor: '#ff6b6b',
        borderWidth: 1.5,
        borderRadius: 6,
        borderSkipped: false,
      },
      {
        label: 'Humidity (%)',
        data: [],
        backgroundColor: 'rgba(78, 205, 196, 0.85)',
        borderColor: '#4ecdc4',
        borderWidth: 1.5,
        borderRadius: 6,
        borderSkipped: false,
      },
      {
        label: 'Sound (dB)',
        data: [],
        backgroundColor: 'rgba(255, 217, 61, 0.85)',
        borderColor: '#ffd93d',
        borderWidth: 1.5,
        borderRadius: 6,
        borderSkipped: false,
      },
      {
        label: 'Vibration (m/s²)',
        data: [],
        backgroundColor: 'rgba(167, 139, 250, 0.85)',
        borderColor: '#a78bfa',
        borderWidth: 1.5,
        borderRadius: 6,
        borderSkipped: false,
      },
    ],
  });

  // 📊 Load sensor_history on mount (so chart isn't empty on page reload)
  useEffect(() => {
    const historyQuery = query(
      ref(database, 'sensor_history'),
      orderByChild('timestamp'),
      limitToLast(50)
    );
    onValue(historyQuery, (snap) => {
      const raw = snap.val();
      if (!raw) return;

      const sorted = Object.values(raw)
        .filter(r => r.timestamp)
        .sort((a, b) => a.timestamp - b.timestamp);

      const buf = bufferRef.current;
      buf.labels = [];
      buf.temperature = [];
      buf.humidity = [];
      buf.sound = [];
      buf.vibration = [];

      sorted.forEach(r => {
        const d = new Date(r.timestamp * 1000);
        const label = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
        buf.labels.push(label);
        buf.temperature.push(Number.isNaN(r.temperature) ? 0 : Number.parseFloat(Number(r.temperature).toFixed(2)));
        buf.humidity.push(Number.isNaN(r.humidity) ? 0 : Number.parseFloat(Number(r.humidity).toFixed(2)));
        buf.sound.push(Number.isNaN(r.sound) ? 0 : Number.parseFloat(Number(r.sound).toFixed(2)));
        buf.vibration.push(Number.isNaN(r.vibration) ? 0 : Number.parseFloat(Number(r.vibration).toFixed(2)));
      });

      if (buf.labels.length > MAX_DATA_POINTS) {
        buf.labels = buf.labels.slice(-MAX_DATA_POINTS);
        buf.temperature = buf.temperature.slice(-MAX_DATA_POINTS);
        buf.humidity = buf.humidity.slice(-MAX_DATA_POINTS);
        buf.sound = buf.sound.slice(-MAX_DATA_POINTS);
        buf.vibration = buf.vibration.slice(-MAX_DATA_POINTS);
      }

      setChartData(prev => ({
        labels: [...buf.labels],
        datasets: [
          { ...prev.datasets[0], data: [...buf.temperature] },
          { ...prev.datasets[1], data: [...buf.humidity] },
          { ...prev.datasets[2], data: [...buf.sound] },
          { ...prev.datasets[3], data: [...buf.vibration] },
        ],
      }));
    }, { onlyOnce: true });
  }, []);

  // 🔥 Firebase real-time listener (live updates)
  useEffect(() => {
    const sensorsRef = ref(database, 'sensors');

    const unsubscribe = onValue(sensorsRef, (snapshot) => {
      const data = snapshot.val();
      if (!data) return;

      const temp      = Number.parseFloat(data.temperature);
      const humidity  = Number.parseFloat(data.humidity);
      const sound     = Number.parseFloat(data.sound);
      const vibration = Number.parseFloat(data.vibration);
      const ts        = data.timestamp;

      const pointTime = (ts && ts > 1_000_000_000) ? new Date(ts * 1000) : new Date();

      if (lastTimestampRef.current && pointTime.getTime() === lastTimestampRef.current) return;
      lastTimestampRef.current = pointTime.getTime();

      const label = pointTime.toLocaleTimeString('en-US', {
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      });

      const buf = bufferRef.current;
      const pushVal = (arr, val) => {
        arr.push(Number.isNaN(val) ? 0 : Number.parseFloat(val.toFixed(2)));
        if (arr.length > MAX_DATA_POINTS) arr.shift();
      };

      buf.labels.push(label);
      if (buf.labels.length > MAX_DATA_POINTS) buf.labels.shift();

      pushVal(buf.temperature, temp);
      pushVal(buf.humidity,    humidity);
      pushVal(buf.sound,       sound);
      pushVal(buf.vibration,   vibration);

      setChartData(prev => ({
        labels: [...buf.labels],
        datasets: [
          { ...prev.datasets[0], data: [...buf.temperature] },
          { ...prev.datasets[1], data: [...buf.humidity] },
          { ...prev.datasets[2], data: [...buf.sound] },
          { ...prev.datasets[3], data: [...buf.vibration] },
        ],
      }));
    }, () => {});

    return () => unsubscribe();
  }, []);

  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 400 },
    plugins: {
      legend: {
        display: true,
        position: 'top',
        labels: {
          usePointStyle: true,
          pointStyle: 'rectRounded',
          padding: 16,
          font: { size: 12, weight: '600' },
          color: colors.text,
        },
      },
      tooltip: {
        enabled: true,
        mode: 'index',
        intersect: false,
        backgroundColor: theme === 'dark' ? 'rgba(15,23,42,0.95)' : 'rgba(0,0,0,0.88)',
        padding: 12,
        titleFont: { size: 12, weight: 'bold' },
        bodyFont: { size: 12 },
        borderColor: '#2962ff',
        borderWidth: 1.5,
        cornerRadius: 8,
        callbacks: {
          label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y}`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: {
          color: colors.textSecondary,
          font: { size: 10 },
          maxRotation: 45,
          minRotation: 0,
          maxTicksLimit: 10,
        },
      },
      y: {
        beginAtZero: true,
        grid: {
          color: colors.grid,
          lineWidth: 1,
        },
        ticks: {
          color: colors.textSecondary,
          font: { size: 10 },
          padding: 6,
        },
        title: {
          display: true,
          text: 'Sensor Value',
          color: colors.text,
          font: { size: 11, weight: '600' },
        },
      },
    },
  }), [colors, theme]);

  const hasData = chartData.labels.length > 0;

  return (
    <div style={{
      width: '100%',
      borderRadius: 12,
      background: colors.background,
      border: `1px solid ${colors.border}`,
      padding: '16px',
      position: 'relative',
    }}>
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <div>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: colors.text }}>
            Real-time Sensor Readings
          </p>
          <p style={{ margin: 0, fontSize: 11, color: colors.textSecondary }}>
            Latest {MAX_DATA_POINTS} readings from Firebase
          </p>
        </div>
        {/* Live badge */}
        <span style={{
          display: 'flex', alignItems: 'center', gap: 6,
          fontSize: 11, fontWeight: 700, color: '#10b981',
          background: 'rgba(16,185,129,0.1)',
          padding: '4px 10px', borderRadius: 20,
          border: '1px solid rgba(16,185,129,0.3)',
        }}>
          <span style={{
            width: 7, height: 7, borderRadius: '50%',
            background: '#10b981', display: 'inline-block',
            animation: 'livePulse 1.8s ease-in-out infinite',
          }} />
          LIVE
        </span>
      </div>

      {/* Chart */}
      <div style={{ width: '100%', height: 260, position: 'relative' }}>
        {!hasData ? (
          <div style={{
            position: 'absolute', inset: 0,
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center',
            color: colors.textSecondary, gap: 10,
          }}>
            <div style={{ fontSize: 36 }}>📡</div>
            <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Waiting for sensor data…</p>
            <p style={{ margin: 0, fontSize: 12 }}>Chart updates automatically when Firebase sends readings</p>
          </div>
        ) : (
          <Bar data={chartData} options={options} />
        )}
      </div>

      <style>{`
        @keyframes livePulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50%       { opacity: 0.4; transform: scale(0.85); }
        }
      `}</style>
    </div>
  );
}

export default SystemActivityChart;
