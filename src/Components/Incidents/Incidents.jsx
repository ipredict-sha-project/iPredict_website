import React, { useMemo, useState } from "react";
import { AlertTriangle, ClipboardList, CheckCircle2, Clock3, MessageSquarePlus } from "lucide-react";
import { useData } from "../../context/DataContext";

function Incidents() {
  const {
    incidents = [],
    alerts = [],
    incidentPlaybooks = [],
    createIncidentFromAlert,
    updateIncidentStatus,
    addIncidentComment,
    applyIncidentPlaybook,
  } = useData();

  const [selectedAlertId, setSelectedAlertId] = useState("");
  const [title, setTitle] = useState("");
  const [owner, setOwner] = useState("");
  const [severity, setSeverity] = useState("Warning");
  const [selectedPlaybookId, setSelectedPlaybookId] = useState("generic");
  const [statusFilter, setStatusFilter] = useState("All");
  const [noteInputs, setNoteInputs] = useState({});

  const formatDateTime = (value) => {
    const numeric = Number(value || 0);
    if (!numeric) return "Unknown";
    const ms = numeric > 1e12 ? numeric : numeric * 1000;
    return new Date(ms).toLocaleString();
  };

  const unlinkedAlerts = useMemo(() => {
    return alerts.filter((alert) => !alert.incidentId && String(alert.status || "").toLowerCase() !== "resolved");
  }, [alerts]);

  const filteredIncidents = useMemo(() => {
    if (statusFilter === "All") return incidents;
    return incidents.filter((incident) => incident.status === statusFilter);
  }, [incidents, statusFilter]);

  const summary = useMemo(() => {
    const open = incidents.filter((item) => item.status === "Open").length;
    const investigating = incidents.filter((item) => item.status === "Investigating").length;
    const resolved = incidents.filter((item) => item.status === "Resolved").length;
    return { open, investigating, resolved };
  }, [incidents]);

  const handleCreateIncident = async () => {
    if (!selectedAlertId) return;

    await createIncidentFromAlert(selectedAlertId, {
      title: title.trim() || undefined,
      owner: owner.trim() || undefined,
      severity,
      playbookId: selectedPlaybookId,
    });

    setSelectedAlertId("");
    setTitle("");
    setOwner("");
    setSeverity("Warning");
    setSelectedPlaybookId("generic");
  };

  const handleAddComment = async (incidentId) => {
    const value = String(noteInputs[incidentId] || "").trim();
    if (!value) return;

    await addIncidentComment(incidentId, value);
    setNoteInputs((prev) => ({ ...prev, [incidentId]: "" }));
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 pb-32">
      <main className="max-w-[1600px] mx-auto px-6 py-8">
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-slate-900">Incident Center</h2>
          <p className="text-slate-500 mt-2">Create and track incidents linked to production alerts.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          <SummaryCard title="Open" value={summary.open} icon={ClipboardList} color="text-orange-600" />
          <SummaryCard title="Investigating" value={summary.investigating} icon={Clock3} color="text-blue-600" />
          <SummaryCard title="Resolved" value={summary.resolved} icon={CheckCircle2} color="text-emerald-600" />
        </div>

        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 mb-6">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">Create Incident From Alert</h3>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <select
              value={selectedAlertId}
              onChange={(e) => setSelectedAlertId(e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm"
            >
              <option value="">Select Alert</option>
              {unlinkedAlerts.map((alert) => (
                <option key={alert.firebaseKey || alert.id} value={alert.id || alert.firebaseKey}>
                  {(alert.id || alert.firebaseKey)} - {alert.deviceName || alert.deviceId || "System"}
                </option>
              ))}
            </select>

            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Incident title (optional)"
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm"
            />

            <input
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              placeholder="Owner (optional)"
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm"
            />

            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm"
            >
              <option value="Critical">Critical</option>
              <option value="Warning">Warning</option>
              <option value="Info">Info</option>
            </select>

            <select
              value={selectedPlaybookId}
              onChange={(e) => setSelectedPlaybookId(e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm"
            >
              {incidentPlaybooks.map((playbook) => (
                <option key={playbook.id} value={playbook.id}>{playbook.title}</option>
              ))}
            </select>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              onClick={handleCreateIncident}
              disabled={!selectedAlertId}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              Create Incident
            </button>
          </div>
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <div className="flex flex-wrap gap-3 items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-slate-900">Incident Queue</h3>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm"
            >
              <option value="All">All</option>
              <option value="Open">Open</option>
              <option value="Investigating">Investigating</option>
              <option value="Resolved">Resolved</option>
            </select>
          </div>

          <div className="space-y-4">
            {filteredIncidents.length === 0 && (
              <div className="text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl p-6 text-center">
                No incidents found.
              </div>
            )}

            {filteredIncidents.map((incident) => (
              <article key={incident.firebaseKey || incident.id} className="border border-slate-200 rounded-xl p-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-sm text-slate-500">#{incident.id}</p>
                    <h4 className="font-semibold text-slate-900 mt-0.5">{incident.title}</h4>
                    <p className="text-sm text-slate-500 mt-1">
                      Source: {incident.source} | Alert: {incident.alertId || "N/A"}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Created: {formatDateTime(incident.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="px-2 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                      {incident.severity}
                    </span>

                    <select
                      value={incident.status}
                      onChange={(e) => updateIncidentStatus(incident.id || incident.firebaseKey, e.target.value)}
                      className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm"
                    >
                      <option value="Open">Open</option>
                      <option value="Investigating">Investigating</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2">
                  <div className="relative">
                    <MessageSquarePlus className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={noteInputs[incident.id] || ""}
                      onChange={(e) => setNoteInputs((prev) => ({ ...prev, [incident.id]: e.target.value }))}
                      placeholder="Add an incident note..."
                      className="w-full border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-sm"
                    />
                  </div>

                  <button
                    onClick={() => handleAddComment(incident.id || incident.firebaseKey)}
                    className="px-3 py-2 text-sm font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Add Note
                  </button>
                </div>

                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-xs font-semibold text-slate-700">
                      Playbook: {incident.playbookTitle || "General Incident Playbook"}
                    </div>
                    <select
                      value={incident.playbookId || "generic"}
                      onChange={(e) => applyIncidentPlaybook?.(incident.id || incident.firebaseKey, e.target.value)}
                      className="border border-slate-200 rounded-lg px-2 py-1 text-xs bg-white"
                    >
                      {incidentPlaybooks.map((playbook) => (
                        <option key={playbook.id} value={playbook.id}>{playbook.title}</option>
                      ))}
                    </select>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {(incident.playbookSteps || []).slice(0, 3).map((step, index) => (
                      <li key={`${incident.id}-step-${index}`} className="text-xs text-slate-600">
                        {index + 1}. {step}
                      </li>
                    ))}
                  </ul>
                </div>

                {incident.comments?.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {incident.comments.slice(-3).map((comment) => (
                      <div key={comment.id} className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                        <span className="font-semibold text-slate-700">{comment.author}:</span> {comment.message}
                      </div>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

function SummaryCard({ title, value, icon, color }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between shadow-sm">
      <div>
        <p className="text-xs uppercase tracking-wide text-slate-500">{title}</p>
        <p className="text-2xl font-bold text-slate-900 mt-1">{value}</p>
      </div>
      {icon ? React.createElement(icon, { className: `w-6 h-6 ${color}` }) : null}
    </div>
  );
}

export default Incidents;
