import React, { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';

export default function DashboardMap({ devices = [], onDeviceMove }) {
  const clampPercent = (value, min, max) => Math.min(max, Math.max(min, value));
  const mapRef = useRef(null);
  const [dragState, setDragState] = useState(null);
  const [localPositions, setLocalPositions] = useState({});
  const [savingDeviceId, setSavingDeviceId] = useState('');

  const hashToPercent = (seed, min, max) => {
    const input = String(seed || 'device');
    let hash = 0;
    for (let i = 0; i < input.length; i += 1) {
      hash = ((hash << 5) - hash) + input.charCodeAt(i);
      hash |= 0;
    }

    const normalized = Math.abs(hash % 1000) / 1000;
    return min + ((max - min) * normalized);
  };

  useEffect(() => {
    setLocalPositions((prev) => {
      const validIds = new Set(devices.map((device) => String(device?.id || '')));
      const next = {};

      Object.entries(prev).forEach(([id, position]) => {
        if (validIds.has(String(id))) {
          next[id] = position;
        }
      });

      return next;
    });
  }, [devices]);

  const getRelativePosition = (event) => {
    const bounds = mapRef.current?.getBoundingClientRect();
    if (!bounds || !bounds.width || !bounds.height) return null;

    const rawLeft = ((event.clientX - bounds.left) / bounds.width) * 100;
    const rawTop = ((event.clientY - bounds.top) / bounds.height) * 100;

    return {
      left: clampPercent(rawLeft, 8, 92),
      top: clampPercent(rawTop, 12, 88),
    };
  };

  const resolvePosition = (device, index) => {
    const localPosition = localPositions[String(device?.id || '')];
    if (localPosition) {
      return localPosition;
    }

    const directX = Number(device?.mapX);
    const directY = Number(device?.mapY);

    if (Number.isFinite(directX) && Number.isFinite(directY)) {
      return {
        left: clampPercent(directX, 8, 92),
        top: clampPercent(directY, 12, 88),
      };
    }

    return {
      left: hashToPercent(`${device?.id || index}-x`, 10, 85),
      top: hashToPercent(`${device?.id || index}-y`, 18, 80),
    };
  };

  const handlePinPointerDown = (deviceId, event) => {
    if (typeof onDeviceMove !== 'function' || !deviceId) return;

    event.preventDefault();
    event.stopPropagation();
    setDragState({ deviceId: String(deviceId) });
  };

  const handleMapPointerMove = (event) => {
    if (!dragState?.deviceId) return;

    const nextPosition = getRelativePosition(event);
    if (!nextPosition) return;

    setLocalPositions((prev) => ({
      ...prev,
      [dragState.deviceId]: nextPosition,
    }));
  };

  const handleMapPointerUp = async (event) => {
    if (!dragState?.deviceId) return;

    const deviceId = dragState.deviceId;
    const nextPosition = localPositions[deviceId] || getRelativePosition(event);
    setDragState(null);

    if (!nextPosition) return;

    let saveSucceeded = true;
    if (typeof onDeviceMove === 'function') {
      setSavingDeviceId(deviceId);
      try {
        const result = await onDeviceMove(deviceId, nextPosition.left, nextPosition.top);
        saveSucceeded = result !== false;
      } catch {
        saveSucceeded = false;
      } finally {
        setSavingDeviceId('');
      }
    }

    setLocalPositions((prev) => {
      const next = { ...prev };
      delete next[deviceId];
      return next;
    });

    if (!saveSucceeded) {
      // If saving fails, the pin falls back to the last stored coordinates from Firebase.
      return;
    }
  };

  const handleMapPointerCancel = () => {
    if (!dragState?.deviceId) return;
    const deviceId = dragState.deviceId;

    setDragState(null);
    setLocalPositions((prev) => {
      const next = { ...prev };
      delete next[deviceId];
      return next;
    });
  };

  const renderDots = () => {
    return devices.slice(0, 10).map((device, i) => {
      const { top, left } = resolvePosition(device, i);
      const isOffline = String(device?.status || '').toLowerCase() === 'offline';
      const isDragging = dragState?.deviceId === String(device?.id || '');
      const isSaving = savingDeviceId === String(device?.id || '');

      return (
        <div
          key={device.id || i}
          className={`absolute group ${typeof onDeviceMove === 'function' ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
          style={{ top: `${top}%`, left: `${left}%` }}
          onPointerDown={(event) => handlePinPointerDown(device.id || i, event)}
        >
          <div className="relative">
            <MapPin className={`w-6 h-6 ${isOffline ? 'text-red-500' : 'text-emerald-500'}`} />
            <div className={`absolute -inset-1 blur-sm rounded-full -z-10 ${isOffline ? 'bg-red-400/50' : 'bg-emerald-400/30'}`}></div>
          </div>
          {/* Tooltip */}
          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-36 bg-slate-900 text-white text-xs p-2 rounded-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all whitespace-nowrap z-10 shadow-xl">
            <p className="font-bold border-b border-slate-700 pb-1 mb-1">{device.name || 'Unknown Device'}</p>
            <p>ID: {device.id?.substring(0,6)}</p>
            <p>Status: {device.status}</p>
            {typeof onDeviceMove === 'function' && <p>{isSaving ? 'Saving position...' : 'Drag to move'}</p>}
            <div className="absolute top-100 left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900"></div>
          </div>
        </div>
      );
    });
  };

  const visibleDevicesCount = Math.min(10, devices.length);
  const hiddenDevicesCount = Math.max(0, devices.length - 10);

  return (
    <div
      ref={mapRef}
      className="relative w-full h-[400px] bg-slate-100 rounded-xl overflow-hidden border border-slate-200 flex items-center justify-center"
      onPointerMove={handleMapPointerMove}
      onPointerUp={handleMapPointerUp}
      onPointerCancel={handleMapPointerCancel}
      onPointerLeave={handleMapPointerCancel}
    >
      {/* Background Grid Pattern to look like a map / factory floor */}
      <div className="absolute inset-0 opacity-10" style={{
        backgroundImage: 'linear-gradient(#64748b 1px, transparent 1px), linear-gradient(90deg, #64748b 1px, transparent 1px)',
        backgroundSize: '20px 20px'
      }}></div>
      
      {/* A stylized blueprint / outline */}
      <div className="absolute inset-4 border-2 border-slate-300 rounded-lg opacity-50"></div>
      <div className="absolute top-10 left-10 w-32 h-32 border-2 border-slate-300 rounded opacity-50"></div>
      <div className="absolute bottom-10 right-20 w-48 h-40 border-2 border-slate-300 rounded opacity-50"></div>
      
      <div className="absolute top-4 left-4 font-bold text-slate-400 uppercase tracking-widest text-sm flex items-center gap-2">
        <MapPin className="w-4 h-4" /> Live Floor Layout
      </div>

      {typeof onDeviceMove === 'function' && (
        <div className="absolute top-4 right-4 rounded-full bg-slate-900/80 px-3 py-1 text-[11px] text-white">
          Drag pins to save device location
        </div>
      )}

      {visibleDevicesCount === 0 && (
        <div className="absolute inset-0 z-10 flex items-center justify-center px-6">
          <div className="max-w-lg rounded-2xl border border-dashed border-slate-400/40 bg-slate-900/40 px-6 py-5 text-center text-slate-100 backdrop-blur-sm">
            <p className="text-sm font-semibold">No devices to render on map.</p>
            <p className="mt-2 text-xs text-slate-200/90">
              Add devices under Firebase Realtime Database at devices/, and ensure your account role is Admin or Super Admin so it can read devices.
            </p>
            <p className="mt-1 text-xs text-slate-200/90">
              Optional: store mapX/mapY (0-100) to control exact location; otherwise fallback placement is automatic.
            </p>
          </div>
        </div>
      )}

      {hiddenDevicesCount > 0 && (
        <div className="absolute bottom-4 right-4 rounded-full bg-slate-900/80 px-3 py-1 text-[11px] text-white">
          +{hiddenDevicesCount} more devices not shown on map
        </div>
      )}
      
      {renderDots()}
    </div>
  );
}
