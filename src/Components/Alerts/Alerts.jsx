import React, { useState, useEffect } from "react";
import {
  Search,
  Bell,
  Activity,
  ChevronDown,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Info,
  Clock,
  MoreHorizontal,
  X,
  TrendingUp,
  ClipboardList,
  Zap,
  User,
  Thermometer,
  Waves,
  Volume2,
  Wind,
  Server,
  ArrowUpRight,
  Settings,
  LogOut,
  Eye,
  Shield,
  FileText,
} from "lucide-react";
import { useData } from "../../context/DataContext";

const ALERTS_VIEW_STORAGE_KEY = "ipredict.alerts.savedView";
const ALERTS_PER_PAGE = 10;

const readSavedAlertsView = () => {
  try {
    const raw = localStorage.getItem(ALERTS_VIEW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
};

function Alerts() {
  const { alerts, updateAlertStatus } = useData();
  const initialSavedView = readSavedAlertsView();
  const [selectedAlert, setSelectedAlert] = useState(null);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState(() => initialSavedView?.searchQuery || "");
  const [severityFilter, setSeverityFilter] = useState(() => initialSavedView?.severityFilter || "All Severity");
  const [statusFilter, setStatusFilter] = useState(() => initialSavedView?.statusFilter || "All Status");
  const [sortOrder, setSortOrder] = useState(() => initialSavedView?.sortOrder || "Newest");
  const [savedView, setSavedView] = useState(() => initialSavedView);
  const [viewMessage, setViewMessage] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  // Dropdown state
  const [activeDropdown, setActiveDropdown] = useState(null);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = () => setActiveDropdown(null);
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!viewMessage) return undefined;
    const timer = setTimeout(() => setViewMessage(""), 2500);
    return () => clearTimeout(timer);
  }, [viewMessage]);

  // ─── Computed Stats ───────────────────────────────────────────────
  const totalAlerts = alerts.length;
  const criticalCount = alerts.filter((a) => a.severity === "Critical").length;
  const warningCount = alerts.filter((a) => a.severity === "Warning").length;
  const resolvedCount = alerts.filter((a) => a.status === "Resolved").length;

  // ─── Filtered & Sorted Alerts ───────────────────────────────────
  const filteredAlerts = alerts
    .filter((alert) => {
      const q = searchQuery.toLowerCase();
      const matchSearch =
        q === "" ||
        alert.id?.toLowerCase().includes(q) ||
        alert.deviceId?.toLowerCase().includes(q) ||
        alert.deviceName?.toLowerCase().includes(q) ||
        alert.sensorId?.toLowerCase().includes(q) ||
        alert.sensorType?.toLowerCase().includes(q) ||
        alert.triggerReason?.toLowerCase().includes(q);

      const matchSeverity =
        severityFilter === "All Severity" || alert.severity === severityFilter;

      const matchStatus =
        statusFilter === "All Status" || alert.status === statusFilter;

      return matchSearch && matchSeverity && matchStatus;
    })
    .sort((a, b) => {
      if (sortOrder === "Newest") return (b.createdAt || 0) - (a.createdAt || 0);
      if (sortOrder === "Severity") {
        const order = { Critical: 0, Warning: 1, Info: 2 };
        return (order[a.severity] ?? 3) - (order[b.severity] ?? 3);
      }
      if (sortOrder === "Status") {
        const order = { New: 0, Active: 1, Acknowledged: 2, Escalated: 3, Resolved: 4 };
        return (order[a.status] ?? 3) - (order[b.status] ?? 3);
      }
      return 0;
    });

  const totalPages = Math.max(1, Math.ceil(filteredAlerts.length / ALERTS_PER_PAGE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * ALERTS_PER_PAGE;
  const paginatedAlerts = filteredAlerts.slice(startIndex, startIndex + ALERTS_PER_PAGE);

  // ─── Handlers ────────────────────────────────────────────────────
  const handleAcknowledge = (id) => {
    updateAlertStatus(id, "Acknowledged");
    if (selectedAlert && selectedAlert.id === id) {
      setSelectedAlert({ ...selectedAlert, status: "Acknowledged" });
    }
  };

  const handleResolve = (id) => {
    updateAlertStatus(id, "Resolved");
    if (selectedAlert && selectedAlert.id === id) {
      setSelectedAlert({ ...selectedAlert, status: "Resolved" });
    }
  };

  const handleEscalate = (id) => {
    updateAlertStatus(id, "Escalated", {
      reason: "Escalated manually from Alerts page",
      level: "Level 1",
    });

    if (selectedAlert && selectedAlert.id === id) {
      setSelectedAlert({ ...selectedAlert, status: "Escalated", escalated: true });
    }
  };

  const handleMarkAllRead = () => {
    alerts
      .filter((a) => a.status === "New")
      .forEach((a) => updateAlertStatus(a.id || a.firebaseKey, "Acknowledged"));
  };

  const toggleDropdown = (e, id) => {
    e.stopPropagation();
    setActiveDropdown(activeDropdown === id ? null : id);
  };

  const handleSelection = (e, setFunction, value) => {
    e.stopPropagation();
    setFunction(value);
    setCurrentPage(1);
    setActiveDropdown(null);
  };

  const handleRowAction = (e, action, alert) => {
    e.stopPropagation();
    if (action === "View Alert") setSelectedAlert(alert);
    if (action === "Acknowledge") handleAcknowledge(alert.id);
    if (action === "Resolve") handleResolve(alert.id);
    if (action === "Escalate") handleEscalate(alert.id || alert.firebaseKey);
    setActiveDropdown(null);
  };

  const saveCurrentView = () => {
    const payload = {
      searchQuery,
      severityFilter,
      statusFilter,
      sortOrder,
      savedAt: Date.now(),
    };

    localStorage.setItem(ALERTS_VIEW_STORAGE_KEY, JSON.stringify(payload));
    setSavedView(payload);
    setViewMessage("Current view saved.");
  };

  const applySavedView = () => {
    if (!savedView) return;
    setSearchQuery(savedView.searchQuery || "");
    setSeverityFilter(savedView.severityFilter || "All Severity");
    setStatusFilter(savedView.statusFilter || "All Status");
    setSortOrder(savedView.sortOrder || "Newest");
    setCurrentPage(1);
    setViewMessage("Saved view applied.");
  };

  const clearSavedView = () => {
    localStorage.removeItem(ALERTS_VIEW_STORAGE_KEY);
    setSavedView(null);
    setViewMessage("Saved view removed.");
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 relative">
      {/* --- Main Content --- */}
      <main className="max-w-[1600px] mx-auto px-6 py-8 pb-32">
        <div className="flex justify-between items-start mb-8">
          <div>
            <h2 className="text-3xl font-bold text-slate-900">Alerts</h2>
            <p className="text-slate-500 mt-1">
              Monitor, investigate, and resolve system incidents across your
              infrastructure
            </p>
          </div>
          <button
            onClick={handleMarkAllRead}
            className="flex items-center gap-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium px-4 py-2 rounded-lg transition-colors shadow-sm"
          >
            <CheckCircle className="w-4 h-4" /> Mark All as Read
          </button>
        </div>

        {/* Summary Cards — live data */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <SummaryCard icon={Bell} title="TOTAL ALERTS" count={totalAlerts} />
          <SummaryCard icon={XCircle} title="CRITICAL ALERTS" count={criticalCount} type="critical" />
          <SummaryCard icon={AlertTriangle} title="WARNING ALERTS" count={warningCount} type="warning" />
          <SummaryCard icon={CheckCircle} title="RESOLVED ALERTS" count={resolvedCount} type="resolved" />
        </div>

        {/* Filters & Toolbar */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 mb-6 flex flex-wrap gap-4 items-center justify-between shadow-sm">
          <div className="relative flex-1 min-w-[300px]">
            <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search by alert ID, device, or sensor"
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <div className="flex gap-4">
            {/* SEVERITY FILTER */}
            <div className="relative">
              <FilterButton
                label={severityFilter}
                onClick={(e) => toggleDropdown(e, "filter-severity")}
                active={activeDropdown === "filter-severity"}
              />
              {activeDropdown === "filter-severity" && (
                <div className="absolute top-12 right-0 w-48 bg-white rounded-xl shadow-xl border border-slate-100 z-30 p-1.5">
                  {["All Severity", "Critical", "Warning", "Info"].map((opt) => (
                    <DropdownItem
                      key={opt}
                      label={opt}
                      onClick={(e) => handleSelection(e, setSeverityFilter, opt)}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* STATUS FILTER */}
            <div className="relative">
              <FilterButton
                label={statusFilter}
                onClick={(e) => toggleDropdown(e, "filter-status")}
                active={activeDropdown === "filter-status"}
              />
              {activeDropdown === "filter-status" && (
                <div className="absolute top-12 right-0 w-48 bg-white rounded-xl shadow-xl border border-slate-100 z-30 p-1.5">
                  {["All Status", "New", "Active", "Acknowledged", "Escalated", "Resolved"].map((opt) => (
                    <DropdownItem
                      key={opt}
                      label={opt}
                      onClick={(e) => handleSelection(e, setStatusFilter, opt)}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* SORT DROPDOWN */}
            <div className="relative">
              <FilterButton
                label={sortOrder}
                onClick={(e) => toggleDropdown(e, "sort")}
                active={activeDropdown === "sort"}
              />
              {activeDropdown === "sort" && (
                <div className="absolute top-12 right-0 w-48 bg-white rounded-xl shadow-xl border border-slate-100 z-30 p-1.5">
                  {["Newest", "Severity", "Status"].map((opt) => (
                    <DropdownItem
                      key={opt}
                      label={opt}
                      onClick={(e) => handleSelection(e, setSortOrder, opt)}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Clear filters */}
            {(searchQuery || severityFilter !== "All Severity" || statusFilter !== "All Status") && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setSeverityFilter("All Severity");
                  setStatusFilter("All Status");
                  setCurrentPage(1);
                }}
                className="px-3 py-2 text-sm text-red-500 hover:bg-red-50 rounded-lg transition-colors font-medium"
              >
                Clear
              </button>
            )}

            <button
              onClick={saveCurrentView}
              className="px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 rounded-lg transition-colors font-medium border border-slate-200"
            >
              Save View
            </button>

            {savedView && (
              <>
                <button
                  onClick={applySavedView}
                  className="px-3 py-2 text-sm text-blue-600 hover:bg-blue-50 rounded-lg transition-colors font-medium"
                >
                  Apply Saved
                </button>
                <button
                  onClick={clearSavedView}
                  className="px-3 py-2 text-sm text-slate-500 hover:bg-slate-100 rounded-lg transition-colors font-medium"
                >
                  Remove Saved
                </button>
              </>
            )}
          </div>
        </div>

        {viewMessage && (
          <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-700">
            {viewMessage}
          </div>
        )}

        {/* Alerts Table */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-visible shadow-sm min-h-[200px]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="px-6 py-4">Alert ID</th>
                <th className="px-6 py-4">Severity</th>
                <th className="px-6 py-4">Device</th>
                <th className="px-6 py-4">Sensor</th>
                <th className="px-6 py-4">Trigger Reason</th>
                <th className="px-6 py-4">Triggered At</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAlerts.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-6 py-16 text-center text-slate-400">
                    {searchQuery || severityFilter !== "All Severity" || statusFilter !== "All Status"
                      ? "No alerts match your filters"
                      : "✅ No alerts — All systems running normally"}
                  </td>
                </tr>
              ) : (
                paginatedAlerts.map((alert) => (
                  <tr
                    key={alert.firebaseKey || alert.id}
                    onClick={() => setSelectedAlert(alert)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="px-6 py-4 font-medium text-slate-900">{alert.id}</td>
                    <td className="px-6 py-4">
                      <SeverityBadge severity={alert.severity} />
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-slate-900">{alert.deviceId}</div>
                      <div className="text-sm text-slate-500">{alert.deviceName}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-slate-900">{alert.sensorId}</div>
                      <div className="text-sm text-slate-500">{alert.sensorType}</div>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-700 max-w-xs">{alert.triggerReason}</td>
                    <td className="px-6 py-4 text-sm text-slate-500 flex items-center gap-2">
                      <Clock className="w-4 h-4" /> {alert.triggeredAt}
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={alert.status} />
                    </td>
                    <td className="px-6 py-4 text-right relative">
                      <button
                        onClick={(e) => toggleDropdown(e, `row-${alert.id}`)}
                        className={`p-2 rounded-full transition-colors ${activeDropdown === `row-${alert.id}` ? "bg-slate-200 text-slate-800" : "hover:bg-slate-200 text-slate-400"}`}
                      >
                        <MoreHorizontal className="w-5 h-5" />
                      </button>

                      {activeDropdown === `row-${alert.id}` && (
                        <div className="absolute right-8 top-10 w-48 bg-white rounded-xl shadow-xl border border-slate-100 z-50 p-1.5 origin-top-right">
                          <DropdownItem icon={Eye} label="View Alert" onClick={(e) => handleRowAction(e, "View Alert", alert)} />
                          {alert.status !== "Acknowledged" && alert.status !== "Resolved" && (
                            <DropdownItem icon={Clock} label="Acknowledge" onClick={(e) => handleRowAction(e, "Acknowledge", alert)} />
                          )}
                          {alert.status !== "Resolved" && (
                            <DropdownItem icon={CheckCircle} label="Resolve" onClick={(e) => handleRowAction(e, "Resolve", alert)} />
                          )}
                          <DropdownItem icon={ArrowUpRight} label="Escalate" onClick={(e) => handleRowAction(e, "Escalate", alert)} />
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {/* Pagination */}
          <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
            <div className="text-sm text-slate-500">
              Showing <span className="font-medium text-slate-900">{filteredAlerts.length === 0 ? 0 : startIndex + 1}</span>
              -
              <span className="font-medium text-slate-900">{Math.min(startIndex + ALERTS_PER_PAGE, filteredAlerts.length)}</span> of{" "}
              <span className="font-medium text-slate-900">{totalAlerts}</span> alerts
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, Math.min(totalPages, p) - 1))}
                className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                disabled={safeCurrentPage === 1}
              >
                Previous
              </button>
              {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${safeCurrentPage === page ? "bg-blue-600 text-white" : "border border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                >
                  {page}
                </button>
              ))}
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, Math.min(totalPages, p) + 1))}
                className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                disabled={safeCurrentPage === totalPages}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* --- Alert Details Modal --- */}
      {selectedAlert && (
        <AlertDetailsModal
          alert={selectedAlert}
          onClose={() => setSelectedAlert(null)}
          onResolve={handleResolve}
        />
      )}
    </div>
  );
}

// --- Helper Components ---

function SummaryCard({ icon: _Icon, title, count, type }) {
  const colorMap = {
    critical: {
      bg: "#fef2f2",
      border: "#fecaca",
      icon: "#dc2626",
      iconBg: "#fee2e2",
      title: "#991b1b",
      value: "#b91c1c",
    },
    warning: {
      bg: "#fff7ed",
      border: "#fed7aa",
      icon: "#ea580c",
      iconBg: "#ffedd5",
      title: "#9a3412",
      value: "#c2410c",
    },
    resolved: {
      bg: "#ecfdf5",
      border: "#bbf7d0",
      icon: "#059669",
      iconBg: "#d1fae5",
      title: "#065f46",
      value: "#047857",
    },
  };
  const colors = colorMap[type] || {
    bg: "#ffffff",
    border: "#e2e8f0",
    icon: "#475569",
    iconBg: "#f1f5f9",
    title: "#334155",
    value: "#0f172a",
  };

  return (
    <div
      className="p-6 rounded-2xl border flex items-center justify-between shadow-sm"
      style={{
        borderColor: colors.border,
        backgroundColor: colors.bg,
      }}
    >
      <div>
        <div
          className="text-xs font-semibold uppercase tracking-wider mb-1"
          style={{ color: colors.title }}
        >
          {title}
        </div>
        <div className="text-3xl font-extrabold" style={{ color: colors.value }}>
          {count}
        </div>
      </div>
      <div
        className="w-12 h-12 rounded-full flex items-center justify-center"
        style={{ backgroundColor: colors.iconBg }}
      >
        {React.createElement(_Icon, { className: 'w-7 h-7', style: { color: colors.icon } })}
      </div>
    </div>
  );
}

function FilterButton({ label, onClick, active }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors ${active ? "bg-slate-50 ring-2 ring-blue-100" : ""}`}
    >
      {label} <ChevronDown className="w-4 h-4 text-slate-400" />
    </button>
  );
}

function DropdownItem({ icon: Icon, label, onClick, color = "text-slate-700", hoverColor = "hover:bg-slate-50" }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${color} ${hoverColor}`}
    >
      {Icon && <Icon className="w-4 h-4" />}
      {label}
    </button>
  );
}

function SeverityBadge({ severity }) {
  const styles = {
    Critical: "bg-red-100 text-red-700 border-red-200",
    Warning: "bg-orange-100 text-orange-700 border-orange-200",
    Info: "bg-blue-100 text-blue-700 border-blue-200",
  };
  const IconMap = { Critical: XCircle, Warning: AlertTriangle, Info };
  const IconComponent = IconMap[severity] || Info;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${styles[severity] || styles.Info}`}>
      <IconComponent className="w-3.5 h-3.5" /> {severity}
    </span>
  );
}

function StatusBadge({ status }) {
  const styles = {
    New: "bg-purple-100 text-purple-700 border-purple-200",
    Acknowledged: "bg-blue-100 text-blue-700 border-blue-200",
    Resolved: "bg-emerald-100 text-emerald-700 border-emerald-200",
    Active: "bg-orange-100 text-orange-700 border-orange-200",
    Escalated: "bg-red-100 text-red-700 border-red-200",
  };
  const IconMap = { New: Zap, Acknowledged: Clock, Resolved: CheckCircle, Active: AlertTriangle, Escalated: ArrowUpRight };
  const IconComponent = IconMap[status] || Info;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${styles[status] || "bg-slate-100 text-slate-700 border-slate-200"}`}>
      <IconComponent className="w-3.5 h-3.5" /> {status}
    </span>
  );
}

// --- Alert Details Modal ---
function AlertDetailsModal({ alert, onClose, onResolve }) {
  const sensorIcons = {
    Pressure: Waves, "Sound Sensor": Volume2, Humidity: Waves,
    Temperature: Thermometer, Gas: Wind, Vibration: Activity, Sound: Volume2,
  };
  const SensorIcon = sensorIcons[alert.sensorType] || Activity;

  const recommendedActions = Array.isArray(alert.recommendedActions) ? alert.recommendedActions : [];
  const timeline = Array.isArray(alert.timeline) ? alert.timeline : [];
  const impact = alert.impact || null;

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-orange-100 rounded-lg">
              <AlertTriangle className="w-6 h-6 text-orange-600" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-900">{alert.id}</h3>
              <p className="text-sm text-slate-500">Alert Investigation & Resolution</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
            <X className="w-6 h-6 text-slate-500" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left Column */}
            <div className="space-y-6">
              {/* Alert Summary */}
              <div className={`p-4 rounded-xl border ${alert.severity === "Critical" ? "bg-red-50 border-red-200" : "bg-orange-50 border-orange-200"}`}>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-slate-500 tracking-wider">ALERT SUMMARY</span>
                  <SeverityBadge severity={alert.severity} />
                </div>
                <p className={`font-medium ${alert.severity === "Critical" ? "text-red-800" : "text-orange-800"}`}>
                  {alert.triggerReason || "System alert triggered"}
                </p>
              </div>

              {/* Alert Information */}
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-4">
                <h4 className="font-semibold text-slate-900 mb-4">Alert Information</h4>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between"><span className="text-slate-500">Alert ID</span><span className="font-medium">{alert.id}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Triggered At</span><span className="font-medium">{alert.triggeredAt}</span></div>
                  <div className="flex justify-between items-center"><span className="text-slate-500">Status</span><StatusBadge status={alert.status} /></div>
                  <div className="flex justify-between"><span className="text-slate-500">Location</span><span className="font-medium">{alert.location || "N/A"}</span></div>
                </div>
              </div>

              {/* Affected Equipment */}
              <div>
                <h4 className="font-semibold text-slate-900 mb-4">Affected Equipment</h4>
                <div className="space-y-3">
                  <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-3">
                    <div className="p-2 bg-blue-100 rounded-lg"><Server className="w-5 h-5 text-blue-600" /></div>
                    <div>
                      <div className="font-medium text-sm">{alert.deviceId || "N/A"}</div>
                      <div className="text-xs text-slate-500">{alert.deviceName || "Unknown Device"}</div>
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-3">
                    <div className="p-2 bg-slate-100 rounded-lg"><SensorIcon className="w-5 h-5 text-slate-600" /></div>
                    <div>
                      <div className="font-medium text-sm">{alert.sensorId || "N/A"}</div>
                      <div className="text-xs text-slate-500">{alert.sensorType || "Unknown Sensor"}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Current Reading */}
              {alert.currentReading && alert.currentReading !== "N/A" && (
                <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 flex items-center justify-between">
                  <div>
                    <div className="text-sm text-slate-500 mb-1">Current Reading</div>
                    <div className="text-2xl font-bold text-red-600">{alert.currentReading}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm text-slate-500 mb-1">Threshold Limit</div>
                    <div className="text-sm font-medium text-slate-900">{alert.thresholdLimit || "N/A"}</div>
                  </div>
                </div>
              )}
            </div>

            {/* Middle Column */}
            <div className="space-y-6">
              {/* Root Cause */}
              <div className="bg-white rounded-xl border border-slate-200 p-6">
                <h4 className="flex items-center gap-2 font-semibold text-slate-900 mb-3">
                  <TrendingUp className="w-5 h-5 text-blue-600" /> Root Cause Analysis
                </h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {alert.rootCause || "Automatic detection triggered by sensor threshold breach. Manual investigation recommended."}
                </p>
              </div>

              {/* Recommended Actions */}
              <div className="bg-blue-50 rounded-xl border border-blue-100 p-6">
                <h4 className="flex items-center gap-2 font-semibold text-blue-900 mb-4">
                  <ClipboardList className="w-5 h-5 text-blue-600" /> Recommended Actions
                </h4>
                {recommendedActions.length > 0 ? (
                  <ul className="space-y-3">
                    {recommendedActions.map((action, index) => (
                      <li key={index} className="flex gap-3">
                        <div className="w-6 h-6 rounded-full bg-blue-200 text-blue-700 flex items-center justify-center font-bold text-xs shrink-0">{index + 1}</div>
                        <span className="text-sm text-blue-800">{action}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul className="space-y-3">
                    {["Investigate the affected device", "Check sensor readings and thresholds", "Acknowledge and monitor the situation", "Contact technical support if issue persists"].map((action, index) => (
                      <li key={index} className="flex gap-3">
                        <div className="w-6 h-6 rounded-full bg-blue-200 text-blue-700 flex items-center justify-center font-bold text-xs shrink-0">{index + 1}</div>
                        <span className="text-sm text-blue-800">{action}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Impact Assessment */}
              {impact && (
                <div className="bg-white rounded-xl border border-slate-200 p-6">
                  <h4 className="font-semibold text-slate-900 mb-4">Impact Assessment</h4>
                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between text-sm mb-2">
                        <span className="text-slate-500">Severity Level</span>
                        <span className={`font-medium ${impact.severity === "High" ? "text-red-600" : "text-orange-600"}`}>{impact.severity}</span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className={`h-full w-3/4 ${impact.severity === "High" ? "bg-red-500" : "bg-orange-500"}`}></div>
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 flex items-center gap-3">
                      <Zap className="w-5 h-5 text-slate-400" />
                      <div>
                        <div className="text-xs text-slate-500">Affected Systems</div>
                        <div className="text-sm font-medium text-slate-900">{impact.affected}</div>
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 flex items-center gap-3">
                      <AlertTriangle className="w-5 h-5 text-orange-500" />
                      <div>
                        <div className="text-xs text-slate-500">Priority</div>
                        <div className="text-sm font-medium text-slate-900">{impact.priority}</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column */}
            <div className="space-y-6">
              {/* Alert Timeline */}
              <div className="bg-white rounded-xl border border-slate-200 p-6">
                <h4 className="font-semibold text-slate-900 mb-4">Alert Timeline</h4>
                {timeline.length > 0 ? (
                  <div className="relative space-y-6 pl-6 after:absolute after:top-2 after:bottom-2 after:left-[11px] after:w-[2px] after:bg-slate-100">
                    {timeline.map((event, index) => (
                      <div key={index} className="relative z-10">
                        <div className={`absolute -left-6 p-1 rounded-full ${event.type === "created" ? "bg-purple-100 text-purple-600" : event.type === "acknowledged" ? "bg-blue-100 text-blue-600" : "bg-emerald-100 text-emerald-600"}`}>
                          {event.type === "created" ? <Zap className="w-3 h-3" /> : event.type === "acknowledged" ? <Clock className="w-3 h-3" /> : <CheckCircle className="w-3 h-3" />}
                        </div>
                        <div className="font-medium text-sm text-slate-900 capitalize">{event.type}</div>
                        <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5"><Clock className="w-3 h-3" /> {event.time}</div>
                        {event.user && <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5"><User className="w-3 h-3" /> {event.user}</div>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="relative space-y-6 pl-6 after:absolute after:top-2 after:bottom-2 after:left-[11px] after:w-[2px] after:bg-slate-100">
                    <div className="relative z-10">
                      <div className="absolute -left-6 p-1 rounded-full bg-purple-100 text-purple-600"><Zap className="w-3 h-3" /></div>
                      <div className="font-medium text-sm text-slate-900">Alert Created</div>
                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5"><Clock className="w-3 h-3" /> {alert.triggeredAt}</div>
                    </div>
                    {alert.status === "Acknowledged" && (
                      <div className="relative z-10">
                        <div className="absolute -left-6 p-1 rounded-full bg-blue-100 text-blue-600"><Clock className="w-3 h-3" /></div>
                        <div className="font-medium text-sm text-slate-900">Acknowledged</div>
                        <div className="text-xs text-slate-500">By admin</div>
                      </div>
                    )}
                    {alert.status === "Resolved" && (
                      <div className="relative z-10">
                        <div className="absolute -left-6 p-1 rounded-full bg-emerald-100 text-emerald-600"><CheckCircle className="w-3 h-3" /></div>
                        <div className="font-medium text-sm text-slate-900">Resolved</div>
                        <div className="text-xs text-slate-500">Issue closed</div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Quick Actions */}
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-4">
                <h4 className="font-semibold text-sm text-slate-900 mb-3">Quick Actions</h4>
                <div className="space-y-2">
                  <QuickActionButton icon={CheckCircle} label="Mark as Resolved" onClick={() => { onResolve(alert.id); onClose(); }} />
                  <QuickActionButton icon={Server} label="View Device Details" />
                  <QuickActionButton icon={Activity} label="View Sensor Details" />
                  <QuickActionButton icon={FileText} label="Export Alert Report" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-white transition-colors">
            Close
          </button>
          {alert.status !== "Resolved" && (
            <button
              onClick={() => { onResolve(alert.id); onClose(); }}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors shadow-sm shadow-blue-200"
            >
              Mark as Resolved
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function QuickActionButton({ icon: _Icon, label, onClick }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center justify-between p-3 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 hover:border-blue-300 transition-all group"
    >
      <span className="flex items-center gap-2">
        {React.createElement(_Icon, { className: "w-4 h-4 text-slate-400 group-hover:text-blue-500" })}
        {label}
      </span>
      <ChevronDown className="w-4 h-4 text-slate-400 -rotate-90 group-hover:text-blue-500" />
    </button>
  );
}

export default Alerts;
