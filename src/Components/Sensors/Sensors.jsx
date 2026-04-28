import React, { useState, useEffect } from "react";
import {
  Search, Activity, Plus, Thermometer, Wind, Droplet,
  Volume2, Gauge, MoreVertical, X, CheckCircle, AlertTriangle,
  XCircle, Signal, Cpu, Clock, ArrowRight, Eye, Edit,
  Settings, Trash, ChevronDown,
} from "lucide-react";
import { useData } from "../../context/DataContext";
import { ref, remove } from "firebase/database";
import { database } from "../../firebase";

function Sensors() {
  const { sensors, devices, addSensor, updateSensor } = useData();

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  // Modal States
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedSensor, setSelectedSensor] = useState(null);
  const [isEditMode, setIsEditMode] = useState(false);

  // Dropdown State
  const [activeActionDropdown, setActiveActionDropdown] = useState(null);
  const [activeFilter, setActiveFilter] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  // Real stats from data
  const totalSensors = sensors.length;
  const activeSensors = sensors.filter(s => s.status === "Active").length;
  const warningSensors = sensors.filter(s => s.status === "Warning").length;
  const offlineSensors = sensors.filter(s => s.status === "Offline").length;

  // Filtered sensors
  const filteredSensors = sensors.filter(sensor => {
    const matchesSearch =
      searchQuery === "" ||
      sensor.id?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      sensor.type?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      sensor.deviceName?.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesType = filterType === "" || sensor.type === filterType;
    const matchesStatus = filterStatus === "" || sensor.status === filterStatus;

    return matchesSearch && matchesType && matchesStatus;
  });

  useEffect(() => {
    const handleClickOutside = () => {
      setActiveActionDropdown(null);
      setActiveFilter(null);
    };
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  const handleRowClick = (sensor) => {
    setSelectedSensor(sensor);
    setIsEditMode(false);
  };

  const handleActionClick = (e, id) => {
    e.stopPropagation();
    setActiveActionDropdown(activeActionDropdown === id ? null : id);
  };

  const handleDeleteSensor = async (sensorId) => {
    try {
      await remove(ref(database, `sensors/${sensorId}`));
      setDeleteConfirm(null);
      setSelectedSensor(null);
    } catch {
      // delete failed silently - UI state unchanged
    }
  };

  const handleMenuOptionClick = (e, action, sensor) => {
    e.stopPropagation();
    setActiveActionDropdown(null);
    switch (action) {
      case "details":
        setSelectedSensor(sensor);
        setIsEditMode(false);
        break;
      case "edit":
        setSelectedSensor(sensor);
        setIsEditMode(true);
        break;
      case "remove":
        setDeleteConfirm(sensor);
        break;
      default:
        break;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 relative">
      <main className="max-w-[1600px] mx-auto px-6 py-8 pb-32">
        <div className="flex justify-between items-start mb-8">
          <div>
            <h2 className="text-3xl font-bold text-slate-900">Sensors</h2>
            <p className="text-slate-500 mt-1">
              Monitor and configure all connected sensors across your infrastructure
            </p>
          </div>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2.5 rounded-lg shadow-sm shadow-blue-200 transition-colors"
          >
            <Plus className="w-5 h-5" /> Add Sensor
          </button>
        </div>

        {/* Real Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <StatCard label="TOTAL SENSORS" value={totalSensors} />
          <StatCard label="ACTIVE SENSORS" value={activeSensors} color="text-emerald-500" />
          <StatCard label="WARNING SENSORS" value={warningSensors} color="text-orange-500" />
          <StatCard label="OFFLINE SENSORS" value={offlineSensors} color="text-slate-400" />
        </div>

        {/* Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 mb-6 flex flex-wrap gap-4 items-center justify-between">
          <div className="relative flex-1 min-w-[300px]">
            <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by sensor ID or sensor type"
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <div className="flex gap-4">
            <FilterButton
              label={filterType || "All Sensor Types"}
              options={["", "Temperature", "Vibration", "Sound", "Gas", "Pressure", "Humidity"]}
              optionLabels={["All Types", "Temperature", "Vibration", "Sound", "Gas", "Pressure", "Humidity"]}
              isOpen={activeFilter === "sensorTypes"}
              onSelect={(val) => { setFilterType(val); setActiveFilter(null); }}
              onClick={(e) => {
                e.stopPropagation();
                setActiveFilter(activeFilter === "sensorTypes" ? null : "sensorTypes");
              }}
            />
            <FilterButton
              label={filterStatus || "All Status"}
              options={["", "Active", "Warning", "Offline"]}
              optionLabels={["All Status", "Active", "Warning", "Offline"]}
              isOpen={activeFilter === "status"}
              onSelect={(val) => { setFilterStatus(val); setActiveFilter(null); }}
              onClick={(e) => {
                e.stopPropagation();
                setActiveFilter(activeFilter === "status" ? null : "status");
              }}
            />
            {(filterType || filterStatus || searchQuery) && (
              <button
                onClick={() => { setFilterType(""); setFilterStatus(""); setSearchQuery(""); }}
                className="px-3 py-2 text-sm text-red-500 hover:bg-red-50 rounded-lg transition-colors font-medium"
              >
                Clear Filters
              </button>
            )}
          </div>
        </div>

        {/* Sensors Table */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm min-h-[200px]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="px-6 py-4">Sensor Type</th>
                <th className="px-6 py-4">Connected Device</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Last Reading</th>
                <th className="px-6 py-4">Last Update</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSensors.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-6 py-16 text-center text-slate-400">
                    No sensors found{searchQuery || filterType || filterStatus ? " matching your filters" : ""}
                  </td>
                </tr>
              ) : (
                filteredSensors.map((sensor) => (
                  <tr
                    key={sensor.id}
                    onClick={() => handleRowClick(sensor)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors group"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600 group-hover:bg-white group-hover:shadow-sm transition-all border border-transparent group-hover:border-slate-200">
                          <SensorIcon type={sensor.type} />
                        </div>
                        <div>
                          <span className="font-medium text-slate-900">{sensor.type}</span>
                          <div className="text-xs text-slate-400">{sensor.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-slate-900 text-sm">{sensor.device}</div>
                      <div className="text-xs text-slate-500">{sensor.deviceName}</div>
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={sensor.status} />
                    </td>
                    <td className="px-6 py-4 font-semibold text-slate-900">{sensor.reading}</td>
                    <td className="px-6 py-4 text-sm text-slate-500">
                      <div className="w-24 leading-tight">{sensor.updated}</div>
                    </td>
                    <td className="px-6 py-4 text-right relative">
                      <button
                        onClick={(e) => handleActionClick(e, sensor.id)}
                        className={`p-2 rounded-full transition-colors ${activeActionDropdown === sensor.id ? "bg-slate-200 text-slate-800" : "text-slate-400 hover:bg-slate-200 hover:text-slate-600"}`}
                      >
                        <MoreVertical className="w-5 h-5" />
                      </button>
                      {activeActionDropdown === sensor.id && (
                        <div className="absolute right-8 top-8 w-56 bg-white rounded-xl shadow-xl border border-slate-100 z-50 overflow-hidden">
                          <div className="p-1.5 space-y-1">
                            <button onClick={(e) => handleMenuOptionClick(e, "details", sensor)} className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-600 rounded-lg transition-colors">
                              <Eye className="w-4 h-4" /> View Details
                            </button>
                            <button onClick={(e) => handleMenuOptionClick(e, "edit", sensor)} className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-600 rounded-lg transition-colors">
                              <Edit className="w-4 h-4" /> Edit Sensor
                            </button>
                            <div className="h-px bg-slate-100 my-1"></div>
                            <button onClick={(e) => handleMenuOptionClick(e, "remove", sensor)} className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                              <Trash className="w-4 h-4" /> Remove Sensor
                            </button>
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
            <div className="text-sm text-slate-500">
              Showing <span className="font-medium text-slate-900">{filteredSensors.length}</span> of{" "}
              <span className="font-medium text-slate-900">{totalSensors}</span> sensors
            </div>
          </div>
        </div>
      </main>

      {/* Modals */}
      {isAddModalOpen && (
        <AddSensorModal
          devices={devices}
          addSensor={addSensor}
          onClose={() => setIsAddModalOpen(false)}
        />
      )}

      {selectedSensor && !isEditMode && (
        <SensorDetailsModal
          sensor={selectedSensor}
          onClose={() => setSelectedSensor(null)}
          onEdit={() => setIsEditMode(true)}
        />
      )}

      {selectedSensor && isEditMode && (
        <EditSensorModal
          sensor={selectedSensor}
          updateSensor={updateSensor}
          onClose={() => { setIsEditMode(false); setSelectedSensor(null); }}
          onCancel={() => setIsEditMode(false)}
        />
      )}

      {/* Delete Confirm Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-sm w-full">
            <div className="w-12 h-12 bg-red-100 rounded-xl flex items-center justify-center mx-auto mb-4">
              <Trash className="w-6 h-6 text-red-600" />
            </div>
            <h3 className="text-lg font-bold text-center text-slate-900 mb-2">Remove Sensor?</h3>
            <p className="text-sm text-slate-500 text-center mb-6">This will permanently delete <strong>{deleteConfirm.id}</strong> from Firebase.</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteConfirm(null)} className="flex-1 px-4 py-2.5 border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              <button onClick={() => handleDeleteSensor(deleteConfirm.id)} className="flex-1 px-4 py-2.5 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── HELPER COMPONENTS ───────────────────────────────────────────────

function StatCard({ label, value, color = "text-slate-900" }) {
  return (
    <div className="p-6 bg-white rounded-2xl border border-slate-200 shadow-sm">
      <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">{label}</div>
      <div className={`text-4xl font-bold ${color}`}>{value}</div>
    </div>
  );
}

function FilterButton({ label, options = [], optionLabels = [], isOpen = false, onClick, onSelect }) {
  return (
    <div className="relative">
      <button onClick={onClick} className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-white transition-colors flex items-center gap-2">
        {label}
        <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>
      {isOpen && options.length > 0 && (
        <div className="absolute top-full left-0 mt-2 bg-white border border-slate-200 rounded-lg shadow-lg z-10 min-w-max">
          {options.map((option, idx) => (
            <button
              key={idx}
              onClick={(e) => { e.stopPropagation(); onSelect(option); }}
              className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 border-b border-slate-100 last:border-b-0 transition-colors"
            >
              {optionLabels[idx] || option}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }) {
  const styles = {
    Active: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Warning: "bg-orange-50 text-orange-700 border-orange-200",
    Offline: "bg-slate-100 text-slate-600 border-slate-200",
  };
  const Icon = status === "Active" ? CheckCircle : status === "Warning" ? AlertTriangle : XCircle;
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${styles[status] || styles.Offline}`}>
      <Icon className="w-3.5 h-3.5" /> {status}
    </span>
  );
}

function SensorIcon({ type }) {
  const icons = { Temperature: Thermometer, Vibration: Activity, Pressure: Gauge, Humidity: Droplet, Gas: Wind, Sound: Volume2 };
  const Icon = icons[type] || Activity;
  return <Icon className="w-5 h-5" />;
}

// ─── ADD SENSOR MODAL ─────────────────────────────────────────────────

function AddSensorModal({ devices, addSensor, onClose }) {
  const [form, setForm] = useState({
    id: "", type: "Temperature", device: "", deviceName: "", location: "", status: "Active", minThreshold: "", maxThreshold: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const deviceOptions = devices.map(d => ({ value: d.id, label: `${d.id} - ${d.name}` }));

  const handleSubmit = async () => {
    if (!form.id || !form.type || !form.device) {
      setError("Sensor ID, Type, and Device are required.");
      return;
    }
    setSaving(true);
    try {
      const selectedDevice = devices.find(d => d.id === form.device);
      await addSensor({
        id: form.id,
        type: form.type,
        device: form.device,
        deviceName: selectedDevice?.name || form.device,
        location: form.location,
        status: form.status,
        reading: "--",
        minThreshold: form.minThreshold,
        maxThreshold: form.maxThreshold,
      });
      onClose();
    } catch (err) {
      setError(err.message || "Failed to add sensor.");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-xl font-bold text-slate-900">Add New Sensor</h3>
            <p className="text-sm text-slate-500">Configure a new sensor and set monitoring thresholds</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
            <X className="w-6 h-6 text-slate-400" />
          </button>
        </div>

        <div className="p-8 overflow-y-auto flex-1 space-y-6">
          {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>}

          <section>
            <h4 className="text-sm font-bold text-slate-900 mb-4 border-b border-slate-100 pb-2">Basic Information</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Sensor ID <span className="text-red-500">*</span></label>
                <input type="text" value={form.id} onChange={e => setForm({...form, id: e.target.value})} placeholder="SENS-001" className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Sensor Type <span className="text-red-500">*</span></label>
                <select value={form.type} onChange={e => setForm({...form, type: e.target.value})} className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white">
                  {["Temperature", "Vibration", "Sound", "Gas", "Pressure", "Humidity"].map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-slate-700 mb-2">Connected Device <span className="text-red-500">*</span></label>
                <select value={form.device} onChange={e => setForm({...form, device: e.target.value})} className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white">
                  <option value="">Select Device</option>
                  {deviceOptions.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-slate-700 mb-2">Location</label>
                <input type="text" value={form.location} onChange={e => setForm({...form, location: e.target.value})} placeholder="Building A - Floor 1" className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-slate-700 mb-2">Initial Status</label>
                <select value={form.status} onChange={e => setForm({...form, status: e.target.value})} className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white">
                  {["Active", "Warning", "Offline"].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          </section>

          <section>
            <h4 className="text-sm font-bold text-slate-900 mb-4 border-b border-slate-100 pb-2">Threshold Configuration</h4>
            <div className="grid grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Minimum Threshold</label>
                <input type="number" value={form.minThreshold} onChange={e => setForm({...form, minThreshold: e.target.value})} placeholder="0" className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Maximum Threshold</label>
                <input type="number" value={form.maxThreshold} onChange={e => setForm({...form, maxThreshold: e.target.value})} placeholder="100" className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              </div>
            </div>
          </section>
        </div>

        <div className="px-8 py-5 border-t border-slate-100 bg-slate-50/50 flex justify-between items-center">
          <button onClick={onClose} className="text-slate-600 font-medium hover:text-slate-900 px-4 py-2 hover:bg-white rounded-lg transition-colors">Cancel</button>
          <button onClick={handleSubmit} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-8 py-2.5 rounded-lg shadow-lg shadow-blue-200 transition-all disabled:opacity-60">
            {saving ? "Saving..." : "Add Sensor"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── EDIT SENSOR MODAL ────────────────────────────────────────────────

function EditSensorModal({ sensor, updateSensor, onClose, onCancel }) {
  const [form, setForm] = useState({
    location: sensor.location || "",
    status: sensor.status || "Active",
    minThreshold: sensor.minThreshold || "",
    maxThreshold: sensor.maxThreshold || "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateSensor(sensor.id, {
        location: form.location,
        status: form.status,
        minThreshold: form.minThreshold,
        maxThreshold: form.maxThreshold,
      });
      onClose();
    } catch (err) {
      setError(err.message || "Failed to update sensor.");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-xl font-bold text-slate-900">Edit Sensor</h3>
            <p className="text-sm text-slate-500">Update configuration for {sensor.id}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
            <X className="w-6 h-6 text-slate-400" />
          </button>
        </div>

        <div className="p-8 overflow-y-auto flex-1 space-y-6">
          {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>}

          <section>
            <h4 className="text-sm font-bold text-slate-900 mb-4 border-b border-slate-100 pb-2">Basic Information</h4>
            <div className="grid grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Sensor ID</label>
                <input type="text" value={sensor.id} disabled className="w-full border border-slate-200 rounded-lg py-2.5 px-4 text-sm bg-slate-50 text-slate-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Type</label>
                <input type="text" value={sensor.type} disabled className="w-full border border-slate-200 rounded-lg py-2.5 px-4 text-sm bg-slate-50 text-slate-500" />
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-semibold text-slate-700 mb-2">Location</label>
                <input type="text" value={form.location} onChange={e => setForm({...form, location: e.target.value})} className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-semibold text-slate-700 mb-2">Status</label>
                <select value={form.status} onChange={e => setForm({...form, status: e.target.value})} className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-sm bg-white">
                  {["Active", "Warning", "Offline"].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          </section>

          <section>
            <h4 className="text-sm font-bold text-slate-900 mb-4 border-b border-slate-100 pb-2">Threshold Configuration</h4>
            <div className="grid grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Minimum Threshold</label>
                <input type="number" value={form.minThreshold} onChange={e => setForm({...form, minThreshold: e.target.value})} className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-2">Maximum Threshold</label>
                <input type="number" value={form.maxThreshold} onChange={e => setForm({...form, maxThreshold: e.target.value})} className="w-full border border-slate-200 rounded-lg py-2.5 px-4 focus:ring-2 focus:ring-blue-500 outline-none text-sm" />
              </div>
            </div>
          </section>
        </div>

        <div className="px-8 py-5 border-t border-slate-100 bg-slate-50/50 flex justify-between items-center">
          <button onClick={onCancel} className="text-slate-600 font-medium hover:text-slate-900 px-4 py-2 hover:bg-white rounded-lg transition-colors">Cancel</button>
          <button onClick={handleSave} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-8 py-2.5 rounded-lg shadow-lg shadow-blue-200 transition-all disabled:opacity-60">
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── SENSOR DETAILS MODAL ─────────────────────────────────────────────

function SensorDetailsModal({ sensor, onClose, onEdit }) {
  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center shadow-md shadow-blue-200">
              <SensorIcon type={sensor.type} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-900">{sensor.id}</h3>
              <p className="text-sm text-slate-500">{sensor.type} Sensor — {sensor.location || "No location set"}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-200 rounded-full transition-colors">
            <X className="w-6 h-6 text-slate-500" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 bg-slate-50/30">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="space-y-6">
              <div className="bg-blue-600 text-white rounded-2xl p-6 shadow-xl shadow-blue-200">
                <div className="text-sm font-medium text-blue-100 mb-2">Current Reading</div>
                <div className="text-5xl font-bold mb-4">{sensor.reading}</div>
                <div className="flex items-center gap-2 text-sm text-blue-100">
                  <Clock className="w-4 h-4" /> Updated {sensor.updated}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                <h4 className="font-bold text-slate-900 mb-4">Sensor Information</h4>
                <div className="space-y-3 text-sm">
                  <InfoRow label="Sensor ID" value={sensor.id} bold />
                  <InfoRow label="Type" value={sensor.type} bold />
                  <InfoRow label="Device" value={sensor.device} bold />
                  <div className="flex justify-between items-center py-1">
                    <span className="text-slate-500">Status</span>
                    <StatusBadge status={sensor.status} />
                  </div>
                  <InfoRow label="Location" value={sensor.location || "N/A"} bold />
                </div>
              </div>
              {(sensor.minThreshold || sensor.maxThreshold) && (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                  <h4 className="font-bold text-slate-900 mb-4">Thresholds</h4>
                  <div className="space-y-3 text-sm">
                    <InfoRow label="Minimum" value={sensor.minThreshold || "Not set"} bold />
                    <InfoRow label="Maximum" value={sensor.maxThreshold || "Not set"} bold />
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-2 space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                <div className="flex justify-between items-center mb-4">
                  <h4 className="font-bold text-slate-900">Sensor Status Overview</h4>
                  <StatusBadge status={sensor.status} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <DetailStat label="Device Name" value={sensor.deviceName || sensor.device} icon={Cpu} />
                  <DetailStat label="Last Updated" value={sensor.updated} icon={Clock} />
                  <DetailStat label="Location" value={sensor.location || "N/A"} icon={Signal} />
                  <DetailStat label="Reading" value={sensor.reading} icon={Activity} />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="px-8 py-4 border-t border-slate-200 bg-white flex justify-end gap-3">
          <button onClick={onClose} className="px-6 py-2.5 text-slate-600 font-medium hover:bg-slate-50 rounded-lg transition-colors">Close</button>
          <button onClick={onEdit} className="px-6 py-2.5 bg-blue-600 text-white font-medium hover:bg-blue-700 rounded-lg shadow-md shadow-blue-200 transition-colors">Edit Sensor</button>
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value, bold }) {
  return (
    <div className="flex justify-between py-1">
      <span className="text-slate-500">{label}</span>
      <span className={`${bold ? "font-bold" : ""} text-slate-900`}>{value}</span>
    </div>
  );
}

function DetailStat({ label, value, icon: _Icon }) {
  return (
    <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-sm">
      <div className="flex items-center gap-2 text-slate-500 text-xs font-medium mb-1">
        {React.createElement(_Icon, { className: "w-3 h-3" })} {label}
      </div>
      <div className="text-base font-bold text-slate-900 truncate">{value}</div>
    </div>
  );
}

export default Sensors;
