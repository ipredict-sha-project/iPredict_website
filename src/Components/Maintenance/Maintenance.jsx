import React, { useMemo, useState } from "react";
import { Wrench, CalendarClock, CheckCircle2, AlertTriangle } from "lucide-react";
import { useData } from "../../context/DataContext";

const getUnixNowSeconds = () => Math.floor(Date.now() / 1000);

function Maintenance() {
  const {
    devices = [],
    maintenanceTasks = [],
    addMaintenanceTask,
    updateMaintenanceStatus,
  } = useData();

  const [form, setForm] = useState({
    deviceId: "",
    taskType: "Inspection",
    priority: "Medium",
    assignedTo: "",
    scheduledFor: "",
    notes: "",
  });
  const [statusFilter, setStatusFilter] = useState("All");

  const [nowSeconds] = useState(() => getUnixNowSeconds());

  const summary = useMemo(() => {
    const scheduled = maintenanceTasks.filter((item) => item.status === "Scheduled").length;
    const inProgress = maintenanceTasks.filter((item) => item.status === "In Progress").length;
    const completed = maintenanceTasks.filter((item) => item.status === "Completed").length;
    const overdue = maintenanceTasks.filter((item) => item.status !== "Completed" && Number(item.scheduledFor || 0) < nowSeconds).length;
    return { scheduled, inProgress, completed, overdue };
  }, [maintenanceTasks, nowSeconds]);

  const filteredTasks = useMemo(() => {
    if (statusFilter === "All") return maintenanceTasks;
    return maintenanceTasks.filter((task) => task.status === statusFilter);
  }, [maintenanceTasks, statusFilter]);

  const formatDateTime = (value) => {
    const numeric = Number(value || 0);
    if (!numeric) return "Unknown";
    const ms = numeric > 1e12 ? numeric : numeric * 1000;
    return new Date(ms).toLocaleString();
  };

  const handleCreateTask = async () => {
    if (!form.deviceId || !form.scheduledFor) return;

    const selectedDevice = devices.find((item) => item.id === form.deviceId);

    await addMaintenanceTask({
      ...form,
      deviceName: selectedDevice?.name || selectedDevice?.deviceId || form.deviceId,
      status: "Scheduled",
    });

    setForm({
      deviceId: "",
      taskType: "Inspection",
      priority: "Medium",
      assignedTo: "",
      scheduledFor: "",
      notes: "",
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 pb-32">
      <main className="max-w-[1600px] mx-auto px-6 py-8">
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-slate-900">Maintenance Module</h2>
          <p className="text-slate-500 mt-2">Plan, assign, and track preventive maintenance tasks.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <Metric title="Scheduled" value={summary.scheduled} icon={CalendarClock} color="text-blue-600" />
          <Metric title="In Progress" value={summary.inProgress} icon={Wrench} color="text-orange-600" />
          <Metric title="Completed" value={summary.completed} icon={CheckCircle2} color="text-emerald-600" />
          <Metric title="Overdue" value={summary.overdue} icon={AlertTriangle} color="text-red-600" />
        </div>

        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 mb-6">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">Create Maintenance Task</h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <select
              value={form.deviceId}
              onChange={(e) => setForm((prev) => ({ ...prev, deviceId: e.target.value }))}
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm"
            >
              <option value="">Select Device</option>
              {devices.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.name || device.id}
                </option>
              ))}
            </select>

            <select
              value={form.taskType}
              onChange={(e) => setForm((prev) => ({ ...prev, taskType: e.target.value }))}
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm"
            >
              <option value="Inspection">Inspection</option>
              <option value="Calibration">Calibration</option>
              <option value="Repair">Repair</option>
              <option value="Replacement">Replacement</option>
            </select>

            <select
              value={form.priority}
              onChange={(e) => setForm((prev) => ({ ...prev, priority: e.target.value }))}
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm"
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </select>

            <input
              value={form.assignedTo}
              onChange={(e) => setForm((prev) => ({ ...prev, assignedTo: e.target.value }))}
              placeholder="Assign to"
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm"
            />

            <input
              type="datetime-local"
              value={form.scheduledFor}
              onChange={(e) => setForm((prev) => ({ ...prev, scheduledFor: e.target.value }))}
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm"
            />

            <input
              value={form.notes}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Notes"
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm"
            />
          </div>

          <div className="mt-4 flex justify-end">
            <button
              onClick={handleCreateTask}
              disabled={!form.deviceId || !form.scheduledFor}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              Add Task
            </button>
          </div>
        </section>

        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-slate-900">Maintenance Queue</h3>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm"
            >
              <option value="All">All</option>
              <option value="Scheduled">Scheduled</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
            </select>
          </div>

          <div className="space-y-3">
            {filteredTasks.length === 0 && (
              <div className="text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl p-6 text-center">
                No maintenance tasks found.
              </div>
            )}

            {filteredTasks.map((task) => {
              const overdue = task.status !== "Completed" && Number(task.scheduledFor || 0) < nowSeconds;
              return (
                <article key={task.firebaseKey || task.id} className="border border-slate-200 rounded-xl p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm text-slate-500">#{task.id}</p>
                      <h4 className="font-semibold text-slate-900 mt-0.5">{task.taskType} - {task.deviceName}</h4>
                      <p className="text-sm text-slate-500 mt-1">
                        Scheduled: {formatDateTime(task.scheduledFor)} | Assigned: {task.assignedTo}
                      </p>
                      {task.notes && <p className="text-sm text-slate-600 mt-2">{task.notes}</p>}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="px-2 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                        {task.priority}
                      </span>
                      {overdue && (
                        <span className="px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700">
                          Overdue
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() => updateMaintenanceStatus(task.id || task.firebaseKey, "Scheduled")}
                      className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 hover:bg-slate-50"
                    >
                      Mark Scheduled
                    </button>
                    <button
                      onClick={() => updateMaintenanceStatus(task.id || task.firebaseKey, "In Progress")}
                      className="px-3 py-1.5 text-xs rounded-lg border border-orange-200 text-orange-700 hover:bg-orange-50"
                    >
                      Start Task
                    </button>
                    <button
                      onClick={() => updateMaintenanceStatus(task.id || task.firebaseKey, "Completed")}
                      className="px-3 py-1.5 text-xs rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                    >
                      Mark Completed
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}

function Metric({ title, value, icon, color }) {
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

export default Maintenance;
