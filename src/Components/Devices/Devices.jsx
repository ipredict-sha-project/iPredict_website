import React, { useState, useEffect, useId } from "react";
import PropTypes from 'prop-types';
import {
  Search,
  Smartphone,
  ChevronDown,
  Plus,
  Wifi,
  WifiOff,
  User,
  X,
  CheckCircle,
  Settings,
  Clock,
  Cpu,
  Activity,
  Signal,
  AlertTriangle,
  Eye,
  Edit,
  Trash,
  UserPlus,
  MoreVertical,
  LogOut,
  Check,
} from "lucide-react";
import AIPredictionModal from '../Analytics/AIPredictionModal';
import { useData } from "../../context/DataContext";

// Mock data replaced with DataContext

const DEVICES_PER_PAGE = 8;

const toText = (value, fallback = "") => {
  if (value === null || value === undefined) return fallback;
  return String(value);
};

const splitWords = (value, fallback = "Unknown") =>
  toText(value, fallback).trim().split(/\s+/).filter(Boolean);

const splitDeviceId = (value) => {
  const parts = toText(value, "Unknown").split("-");
  return {
    head: parts[0] || "Unknown",
    tail: parts.length > 1 ? parts.slice(1).join("-") : "",
  };
};

const getDevicePublicId = (device) =>
  toText(device?.deviceId || device?.id, "");

const createAutoDeviceDraft = (devices = []) => {
  const maxDeviceNumber = devices.reduce((maxValue, device) => {
    const candidate = getDevicePublicId(device).toUpperCase();
    const match = /^DEV-(\d+)$/.exec(candidate);
    if (!match) return maxValue;
    return Math.max(maxValue, Number(match[1]));
  }, 0);

  const deviceId = `DEV-${String(maxDeviceNumber + 1).padStart(3, "0")}`;

  const usedIps = new Set(
    devices
      .map((device) => toText(device?.ip, "").trim())
      .filter(Boolean),
  );

  let ip = "";
  for (let host = 101; host <= 250; host += 1) {
    const candidate = `192.168.1.${host}`;
    if (!usedIps.has(candidate)) {
      ip = candidate;
      break;
    }
  }

  if (!ip) {
    ip = `192.168.1.${Math.floor(10 + Math.random() * 240)}`;
  }

  const maxFirmware = devices.reduce(
    (best, device) => {
      const candidate = toText(device?.firmware, "").trim();
      const match = /^v?(\d+)\.(\d+)\.(\d+)$/i.exec(candidate);
      if (!match) return best;

      const next = {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3]),
      };

      if (
        next.major > best.major ||
        (next.major === best.major && next.minor > best.minor) ||
        (next.major === best.major && next.minor === best.minor && next.patch > best.patch)
      ) {
        return next;
      }

      return best;
    },
    { major: 1, minor: 0, patch: 0 },
  );

  const firmware = `v${maxFirmware.major}.${maxFirmware.minor}.${maxFirmware.patch + 1}`;

  return {
    deviceId,
    name: "",
    type: "Temperature Sensor",
    status: "Offline",
    ip,
    firmware,
  };
};

function Devices() {
  const data = useData() || {};
  const {
    devices = [],
    users = [],
    commands = [],
    addDevice,
    updateDevice,
    removeDevice,
    sendDeviceCommand,
    hasPermission,
  } = data;

  // Modal States
  const [activeModal, setActiveModal] = useState(null); // 'register', 'details', 'edit', 'assign', 'command', null
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [predictingDevice, setPredictingDevice] = useState(null);
  const [commandText, setCommandText] = useState("");
  const [sendingCommand, setSendingCommand] = useState(false);

  // Dropdown States
  const [activeDropdown, setActiveDropdown] = useState(null); // 'status', 'assignment', 'sort', 'profile'
  const [activeRowMenu, setActiveRowMenu] = useState(null); // Track which row's menu is open
  // SECURITY FIX: Replace window.confirm() with a React modal.
  // window.confirm() can be suppressed/spoofed by browser extensions; a React modal cannot.
  const [deleteTarget, setDeleteTarget] = useState(null); // device id pending deletion

  // Form States
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Status");
  const [assignmentFilter, setAssignmentFilter] = useState("All Assignments");
  const [sortOrder, setSortOrder] = useState("Newest");
  const [currentPage, setCurrentPage] = useState(1);
  const [newDeviceData, setNewDeviceData] = useState(() => createAutoDeviceDraft([]));
  const [selectedUserForAssign, setSelectedUserForAssign] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
   
  const [statusMessage, setStatusMessage] = useState("");
   
  const [isError, setIsError] = useState(false);

  const canManageDevices = typeof hasPermission === "function"
    ? hasPermission("devices.manage")
    : true;
  const canManageCommands = typeof hasPermission === "function"
    ? hasPermission("commands.manage")
    : true;

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = () => {
      setActiveDropdown(null);
      setActiveRowMenu(null);
    };
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!selectedUserForAssign && users.length > 0) {
      setSelectedUserForAssign(users[0]);
    }
  }, [users, selectedUserForAssign]);

  // Filter devices based on search, status, and assignment
  const filteredDevices = devices.filter((device) => {
    const deviceId = getDevicePublicId(device);
    const deviceName = toText(device?.name, "");
    const deviceStatus = toText(device?.status, "");

    const matchesSearch =
      deviceId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      deviceName.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesStatus =
      statusFilter === "All Status" ||
      deviceStatus.toLowerCase() === statusFilter.toLowerCase();

    const matchesAssignment =
      assignmentFilter === "All Assignments" ||
      (assignmentFilter === "Assigned" && device.assignedTo) ||
      (assignmentFilter === "Unassigned" && !device.assignedTo);

    return matchesSearch && matchesStatus && matchesAssignment;
  });

  const totalPages = Math.max(1, Math.ceil(filteredDevices.length / DEVICES_PER_PAGE));
  const startIndex = (currentPage - 1) * DEVICES_PER_PAGE;
  const paginatedDevices = filteredDevices.slice(startIndex, startIndex + DEVICES_PER_PAGE);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, assignmentFilter, sortOrder]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  // Handlers
  const openRegister = () => {
    setNewDeviceData(createAutoDeviceDraft(devices));
    setActiveModal("register");
  };
  const openDetails = (device) => {
    setSelectedDevice(device);
    setActiveModal("details");
  };
  const openEdit = (device) => {
    setSelectedDevice(device);
    setNewDeviceData({
      deviceId: getDevicePublicId(device),
      name: toText(device?.name, ""),
      type: toText(device?.type, "Temperature Sensor"),
      status: toText(device?.status, "Offline"),
      ip: toText(device?.ip, ""),
      firmware: toText(device?.firmware, ""),
    });
    setActiveModal("edit");
  };
  const openAssign = (device, e) => {
    e?.stopPropagation();
    setSelectedDevice(device);
    setSelectedUserForAssign(users[0] || null);
    setActiveModal("assign");
  };
  const openCommand = (device, e) => {
    e?.stopPropagation();
    setSelectedDevice(device);
    setCommandText("REBOOT");
    setActiveModal("command");
  };
  const closeModal = () => {
    setActiveModal(null);
    setSelectedDevice(null);
    setNewDeviceData(createAutoDeviceDraft(devices));
    setCommandText("");
  };

  // Register/Add Device
  const handleAddDevice = async () => {
    if (!newDeviceData.deviceId || !newDeviceData.name) {
      setStatusMessage("Please fill in all required fields");
      setIsError(true);
      return;
    }
    setIsLoading(true);
    setStatusMessage("");
    try {
      const payload = {
        ...newDeviceData,
        id: newDeviceData.deviceId,
        deviceId: newDeviceData.deviceId,
        ip: newDeviceData.ip,
        firmware: newDeviceData.firmware,
      };
      await addDevice(payload);
      setStatusMessage("Device registered successfully!");
      setIsError(false);
      setTimeout(() => closeModal(), 800);
    } catch (error) {
      setStatusMessage(error?.message || "Failed to register device");
      setIsError(true);
    } finally {
      setIsLoading(false);
    }
  };

  // Update Device
  const handleUpdateDevice = async () => {
    if (!selectedDevice) return;
    setIsLoading(true);
    setStatusMessage("");
    try {
      await updateDevice(selectedDevice.id, {
        ...newDeviceData,
        id: newDeviceData.deviceId,
        deviceId: newDeviceData.deviceId,
      });
      setStatusMessage("Device updated successfully!");
      setIsError(false);
      setTimeout(() => closeModal(), 800);
    } catch (error) {
      setStatusMessage(error?.message || "Failed to update device");
      setIsError(true);
    } finally {
      setIsLoading(false);
    }
  };

  // Delete Device
  const handleDeleteDevice = (deviceId) => {
    if (!canManageDevices || typeof removeDevice !== 'function') {
      setStatusMessage('You do not have permission to remove devices');
      setIsError(true);
      return;
    }
    // SECURITY FIX: Use React modal instead of window.confirm()
    setDeleteTarget(deviceId);
  };

  const handleConfirmDeleteDevice = async () => {
    if (!deleteTarget) { setDeleteTarget(null); return; }
    setIsLoading(true);
    setStatusMessage('');
    try {
      await removeDevice(deleteTarget);
      setStatusMessage('Device deleted successfully!');
      setIsError(false);
      setActiveRowMenu(null);
    } catch (error) {
      setStatusMessage(error?.message || 'Failed to delete device');
      setIsError(true);
    } finally {
      setIsLoading(false);
      setDeleteTarget(null);
    }
  };

  // Assign Device to User
  const handleAssignDevice = async () => {
    if (!selectedDevice || !selectedUserForAssign) return;
    setIsLoading(true);
    setStatusMessage("");
    try {
      await updateDevice(selectedDevice.id, {
        assignedTo: {
          id: selectedUserForAssign.id,
          name: selectedUserForAssign.name,
          initials: selectedUserForAssign.initials,
          color: selectedUserForAssign.color,
        },
      });
      setStatusMessage("Device assigned successfully!");
      setIsError(false);
      setTimeout(() => closeModal(), 800);
    } catch (error) {
      setStatusMessage(error?.message || "Failed to assign device");
      setIsError(true);
    } finally {
      setIsLoading(false);
    }
  };

  // Send Command to Firebase (for Raspberry Pi / Mobile)
  const handleSendCommand = async () => {
    if (!canManageCommands || typeof sendDeviceCommand !== "function") {
      setStatusMessage("You do not have permission to send commands");
      setIsError(true);
      return;
    }

    if (!selectedDevice || !commandText.trim()) return;
    setSendingCommand(true);
    setStatusMessage("");
    try {
      const commandId = await sendDeviceCommand({
        deviceId: getDevicePublicId(selectedDevice) || selectedDevice.id,
        command: commandText,
      });
      setStatusMessage(`Command ${commandId} sent to device queue.`);
      setIsError(false);
      setTimeout(() => closeModal(), 800);
    } catch (err) {
      setStatusMessage(err?.message || "Failed to send command");
      setIsError(true);
    } finally {
      setSendingCommand(false);
    }
  };

  return (
    <>
      {predictingDevice && <AIPredictionModal device={predictingDevice} onClose={() => setPredictingDevice(null)} />}
      {deleteTarget && (
        <ConfirmActionModal
          title="Delete Device"
          message="Are you sure you want to delete this device? This action cannot be undone."
          confirmLabel="Delete"
          tone="danger"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDeleteDevice}
        />
      )}
      <div className="min-h-screen bg-slate-50 font-sans text-slate-900 relative">
      {/* --- Main Content --- */}
      <main className="max-w-[1600px] mx-auto px-6 py-8 pb-32">
        <div className="flex justify-between items-start mb-8">
          <div>
            <h2 className="text-3xl font-bold text-slate-900">Devices</h2>
            <p className="text-slate-500 mt-1">
              Manage registered devices and assign them to users
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={openRegister}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2.5 rounded-lg shadow-sm shadow-blue-200 transition-colors"
            >
              <Plus className="w-5 h-5" /> Add Device
            </button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-6 mb-8">
          <StatCard label="TOTAL DEVICES" value={devices.length.toString()} />
          <StatCard 
            label="ONLINE DEVICES" 
            value={devices.filter(d => d.status === "Online").length.toString()} 
            color="text-emerald-500" 
          />
          <StatCard 
            label="OFFLINE DEVICES" 
            value={devices.filter(d => d.status === "Offline").length.toString()} 
            color="text-slate-400" 
          />
          <StatCard 
            label="ASSIGNED DEVICES" 
            value={devices.filter(d => d.assignedTo).length.toString()} 
            color="text-blue-600" 
          />
          <StatCard
            label="UNASSIGNED DEVICES"
            value={devices.filter(d => !d.assignedTo).length.toString()}
            color="text-orange-500"
          />
        </div>

        {/* Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 mb-6 flex flex-wrap gap-4 items-center justify-between">
          <div className="relative flex-1 min-w-[300px]">
            <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by device ID or device name"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <div className="flex gap-4">
            <FilterButton
              label={statusFilter}
              options={["All Status", "Online", "Offline"]}
              isOpen={activeDropdown === "status"}
              onClick={(e) => {
                e.stopPropagation();
                setActiveDropdown(
                  activeDropdown === "status" ? null : "status",
                );
              }}
              onSelect={(value) => {
                setStatusFilter(value);
                setActiveDropdown(null);
              }}
            />
            <FilterButton
              label={assignmentFilter}
              options={["All Assignments", "Assigned", "Unassigned"]}
              isOpen={activeDropdown === "assignment"}
              onClick={(e) => {
                e.stopPropagation();
                setActiveDropdown(
                  activeDropdown === "assignment" ? null : "assignment",
                );
              }}
              onSelect={(value) => {
                setAssignmentFilter(value);
                setActiveDropdown(null);
              }}
            />
            <FilterButton
              label={sortOrder}
              options={["Newest", "Last Seen", "Status", "Name"]}
              isOpen={activeDropdown === "sort"}
              onClick={(e) => {
                e.stopPropagation();
                setActiveDropdown(activeDropdown === "sort" ? null : "sort");
              }}
              onSelect={(value) => {
                setSortOrder(value);
                setActiveDropdown(null);
              }}
            />
          </div>
        </div>

        {/* Devices Table */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="px-6 py-4">Device ID</th>
                <th className="px-6 py-4">Device Name</th>
                <th className="px-6 py-4">Device Type</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Assigned User</th>
                <th className="px-6 py-4">Last Seen</th>
                <th className="px-6 py-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedDevices.map((device) => (
                <tr
                  key={device.id}
                  onClick={() => openDetails(device)}
                  className="hover:bg-slate-50 cursor-pointer transition-colors group"
                >
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0">
                        <Smartphone className="w-5 h-5" />
                      </div>
                      <div className="font-bold text-slate-900 text-sm w-12">
                        {splitDeviceId(getDevicePublicId(device)).head}
                        <br />
                        {splitDeviceId(getDevicePublicId(device)).tail && (
                          <span className="text-slate-500 font-normal">
                            -{splitDeviceId(getDevicePublicId(device)).tail}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 font-medium text-slate-900">
                    {toText(device.name, "Unknown")}
                  </td>
                  <td className="px-6 py-4 text-slate-500 text-sm">
                    {splitWords(device.type, "Sensor Device").map((word, i) => (
                      <div key={`${device.id}-type-${word}`}>{word}</div>
                    ))}
                  </td>
                  <td className="px-6 py-4">
                    <div
                      className={`flex items-center gap-1.5 text-sm font-medium ${device.status === "Online" ? "text-emerald-600" : "text-slate-400"}`}
                    >
                      {device.status === "Online" ? (
                        <Wifi className="w-4 h-4" />
                      ) : (
                        <WifiOff className="w-4 h-4" />
                      )}
                      {device.status}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    {device.assignedTo ? (
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-8 h-8 rounded-full ${device.assignedTo.color || "bg-blue-600"} text-white flex items-center justify-center text-xs font-medium`}
                        >
                          {toText(device.assignedTo.initials, "UN")}
                        </div>
                        <div className="text-sm font-medium text-slate-900">
                          {splitWords(device.assignedTo.name, "Unknown User")[0]}
                          <br />
                          {splitWords(device.assignedTo.name, "Unknown User")[1] && (
                            <span className="text-slate-500 font-normal">
                              {splitWords(device.assignedTo.name, "Unknown User")[1]}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={(e) => openAssign(device, e)}
                        className="flex items-center gap-1 text-blue-600 text-sm font-medium hover:underline"
                      >
                        <User className="w-4 h-4" /> Assign User
                      </button>
                    )}
                  </td>
                  <td className="px-6 py-4 text-sm">
                    <button
                        onClick={(e) => openCommand(device, e)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition-colors"
                      >
                        <Activity className="w-3.5 h-3.5" /> Send Command
                    </button>
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-500">
                    <div className="w-24 leading-tight">
                      {toText(device.lastSeen, "Unknown").replace(" ", "\n")}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right relative">
                    <div className="inline-block">
                      <ActionMenu
                        isOpen={activeRowMenu === device.id}
                        onToggle={(e) => {
                          e.stopPropagation();
                          setActiveRowMenu(
                            activeRowMenu === device.id ? null : device.id,
                          );
                        }}
                        onAction={(action) => {
                          setActiveRowMenu(null);
                          switch (action) {
                            case "details":
                              openDetails(device);
                              break;
                            case "edit":
                              openEdit(device);
                              break;
                            case "assign":
                              openAssign(device, new Event("click"));
                              break;
                            case "command":
                              openCommand(device, new Event("click"));
                              break;
                            case "remove":
                              handleDeleteDevice(device.id || getDevicePublicId(device));
                              break;
                            default:
                              break;
                          }
                        }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Pagination */}
          <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
            <div className="text-sm text-slate-500">
              Showing <span className="font-medium text-slate-900">{filteredDevices.length === 0 ? 0 : startIndex + 1}</span>-{" "}
              <span className="font-medium text-slate-900">{Math.min(startIndex + DEVICES_PER_PAGE, filteredDevices.length)}</span> of{" "}
              <span className="font-medium text-slate-900">{filteredDevices.length}</span> devices
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Previous
              </button>
              {totalPages > 1 &&
                Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
                  <button
                    key={page}
                    onClick={() => setCurrentPage(page)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium ${currentPage === page ? "bg-blue-600 text-white shadow-sm shadow-blue-200" : "border border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                  >
                    {page}
                  </button>
                ))}
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* --- MODALS --- */}

      {/* 1. Register Device Modal */}
      {activeModal === "register" && (
        <ModalLayout
          title="Register New Device"
          subtitle="Register a new device to the system"
          onClose={closeModal}
        >
          <div className="space-y-6">
            <InfoBanner
              icon={Settings}
              title="New Device Registration"
              desc="Fill in the details below to register a new device"
            />

            {/* Basic Info */}
            <Section
              title="Basic Information"
              subtitle="Device identification and type"
            >
              <div className="flex justify-end mb-3">
                <button
                  type="button"
                  onClick={() => {
                    const autoDraft = createAutoDeviceDraft(devices);
                    setNewDeviceData((prev) => ({
                      ...prev,
                      deviceId: autoDraft.deviceId,
                      ip: autoDraft.ip,
                      firmware: autoDraft.firmware,
                    }));
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Refresh Auto Values
                </button>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="Device ID"
                  placeholder="DEV-001"
                  subtitle="Generated automatically"
                  value={newDeviceData.deviceId}
                  disabled
                />
                <Input
                  label="Device Name"
                  placeholder="Temperature Sensor A1"
                  value={newDeviceData.name}
                  onChange={(e) => setNewDeviceData({ ...newDeviceData, name: e.target.value })}
                />
                <div className="col-span-2">
                  <label htmlFor="device-type-select" className="block text-sm font-semibold text-slate-700 mb-2">
                    Device Type
                  </label>
                  <div className="relative">
                    <select
                      id="device-type-select"
                      value={newDeviceData.type}
                      onChange={(e) => setNewDeviceData({ ...newDeviceData, type: e.target.value })}
                      className="w-full border border-slate-200 rounded-lg py-2.5 px-4 appearance-none bg-white text-slate-900 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                      <option>Temperature Sensor</option>
                      <option>Motion Detector</option>
                      <option>Pressure Sensor</option>
                      <option>Humidity Sensor</option>
                    </select>
                    <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  </div>
                </div>
              </div>
            </Section>

            {/* Technical Details */}
            <Section
              title="Technical Details"
              subtitle="Network and firmware information"
              icon={Cpu}
            >
              <Input
                label="IP Address"
                subtitle="Generated automatically"
                className="mb-4"
                value={newDeviceData.ip || ""}
                disabled
              />
              <Input 
                label="Firmware Version" 
                subtitle="Generated automatically"
                value={newDeviceData.firmware || ""}
                disabled
              />
            </Section>

            {/* Security */}
            <Section
              title="Security & Authentication"
              subtitle="Device credentials for secure connection"
              icon={AlertTriangle}
              iconColor="text-orange-500 bg-orange-50"
            >
              <Input
                label="Device Secret / Password"
                placeholder="Enter device authentication secret"
              />
              <div className="flex items-center gap-2 mt-2 text-xs text-slate-500">
                <AlertTriangle className="w-3 h-3" /> This secret is used for
                device authentication and cannot be changed later
              </div>
            </Section>

            {/* Status Config */}
            <Section
              title="Status Configuration"
              subtitle="Set the initial device status"
              icon={Activity}
              iconColor="text-emerald-600 bg-emerald-50"
            >
              <div className="flex items-center justify-between p-4 border border-slate-100 rounded-xl bg-slate-50/50">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-slate-200 rounded-full text-slate-500">
                    <WifiOff className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      Device Status
                    </div>
                    <div className="text-xs text-slate-500">
                      Currently set as{" "}
                      <span className="font-bold text-slate-700">{newDeviceData.status}</span>
                    </div>
                  </div>
                </div>
                <ToggleSwitch 
                  checked={newDeviceData.status === "Online"}
                  onChange={(checked) => setNewDeviceData({ ...newDeviceData, status: checked ? "Online" : "Offline" })}
                />
              </div>
            </Section>
          </div>

          <div className="flex justify-end gap-3 mt-8 pt-4 border-t border-slate-100">
            <button
              onClick={closeModal}
              className="px-6 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleAddDevice}
              disabled={isLoading}
              className="px-6 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              {isLoading ? "Registering..." : "Register Device"}
            </button>
          </div>
        </ModalLayout>
      )}

      {/* 1.5 Send Command Modal */}
      {activeModal === "command" && selectedDevice && (
        <ModalLayout
          title="Send IoT Command"
          subtitle={`Control device ${selectedDevice.name} remotely`}
          onClose={closeModal}
        >
          <div className="space-y-6">
            <InfoBanner
              icon={Activity}
              title="Remote Actuator Control"
              desc="Send an instant command via Firebase to be executed by the Raspberry Pi / Edge device."
            />
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              Latest lifecycle: {
                commands
                  .find((item) => String(item.deviceId) === String(getDevicePublicId(selectedDevice) || selectedDevice.id))
                  ?.status || "No previous command"
              }
            </div>
            {statusMessage && (
              <div className={`p-4 rounded-xl text-sm font-medium ${isError ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
                {statusMessage}
              </div>
            )}
            
            <Section title="Command Payload" subtitle="The action the device should take">
              <label htmlFor="command-select" className="block text-sm font-semibold text-slate-700 mb-2">Select Command</label>
              <select
                id="command-select"
                value={commandText}
                onChange={(e) => setCommandText(e.target.value)}
                className="w-full border border-slate-200 rounded-lg py-2.5 px-4 bg-white text-slate-900 text-sm focus:ring-2 focus:ring-slate-900 outline-none mb-4"
              >
                <option value="REBOOT">Reboot Device</option>
                <option value="CALIBRATE">Calibrate Sensors</option>
                <option value="TURN_ON_FAN">Turn On Fan (Actuator)</option>
                <option value="TURN_OFF_FAN">Turn Off Fan (Actuator)</option>
                <option value="SOUND_ALARM">Sound Alarm Siren</option>
                <option value="STOP_ALARM">Stop Alarm Siren</option>
              </select>
            </Section>
            
            <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-slate-100">
              <button onClick={closeModal} className="px-6 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50">
                Cancel
              </button>
              <button 
                onClick={handleSendCommand} 
                disabled={sendingCommand}
                className="px-6 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-sm font-medium transition-all"
              >
                {sendingCommand ? "Sending..." : "Execute Command"}
              </button>
            </div>
          </div>
        </ModalLayout>
      )}

      {/* 2. Device Details Modal */}
      {activeModal === "details" && selectedDevice && (
        <ModalLayout
          title="Device Details"
          subtitle={`Complete information for ${selectedDevice.name}`}
          onClose={closeModal}
        >
          <div className="space-y-6">
            {/* Header Card */}
            <div className="bg-slate-50 rounded-2xl p-6 border border-slate-100 flex items-start gap-4">
              <div className="w-16 h-16 bg-blue-600 rounded-2xl flex items-center justify-center shadow-lg shadow-blue-200">
                <Smartphone className="w-8 h-8 text-white" />
              </div>
              <div className="flex-1">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="text-xl font-bold text-slate-900">
                      {selectedDevice.name}
                    </h3>
                    <span className="text-xs bg-slate-200 text-slate-600 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider">
                      {getDevicePublicId(selectedDevice)}
                    </span>
                  </div>
                  <button
                    onClick={() => openEdit(selectedDevice)}
                    className="text-blue-600 hover:underline text-sm font-medium"
                  >
                    Edit
                  </button>
                </div>
                <div className="flex gap-2 mt-4">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${selectedDevice.status === "Online" ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : "bg-slate-100 text-slate-600 border border-slate-200"}`}
                  >
                    {selectedDevice.status === "Online" ? (
                      <Wifi className="w-3 h-3" />
                    ) : (
                      <WifiOff className="w-3 h-3" />
                    )}{" "}
                    {selectedDevice.status}
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                    <Smartphone className="w-3 h-3" /> {selectedDevice.type}
                  </span>
                </div>
              </div>
            </div>

            {/* Info Grid */}
            <Section
              title="Device Information"
              subtitle="Technical specifications and details"
              icon={Settings}
              iconColor="text-blue-500 bg-blue-50"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <DetailBox
                  label="Device Type"
                  value={selectedDevice.type}
                  icon={Smartphone}
                />
                <DetailBox
                  label="Status"
                  value={selectedDevice.status}
                  icon={Wifi}
                  valueColor={
                    selectedDevice.status === "Online"
                      ? "text-emerald-600"
                      : "text-slate-500"
                  }
                />
                <DetailBox
                  label="Last Seen"
                  value={selectedDevice.lastSeen || "Unknown"}
                  icon={Clock}
                />
                <DetailBox
                  label="Registered"
                  value={selectedDevice.createdAt ? new Date(selectedDevice.createdAt * 1000).toLocaleDateString() : "Just now"}
                  icon={CheckCircle}
                />
                <DetailBox
                  label="IP Address"
                  value={selectedDevice.ip || "Unknown"}
                  icon={Signal}
                />
                <DetailBox label="Firmware" value={selectedDevice.firmware || "Unknown"} icon={Cpu} />
              </div>
            </Section>

            {/* Assigned User */}
            <Section
              title="Assigned User"
              subtitle="Currently managing this device"
              icon={User}
              iconColor="text-purple-500 bg-purple-50"
            >
              {selectedDevice.assignedTo ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-full ${selectedDevice.assignedTo.color} text-white flex items-center justify-center font-bold text-sm`}
                    >
                      {selectedDevice.assignedTo.initials}
                    </div>
                    <div>
                      <div className="font-bold text-sm text-slate-900">
                        {selectedDevice.assignedTo.name}
                      </div>
                      <div className="text-xs text-slate-500">Technician</div>
                    </div>
                  </div>
                  <button
                    onClick={(e) => openAssign(selectedDevice, e)}
                    className="text-blue-600 text-sm font-medium hover:underline"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-8 flex flex-col items-center justify-center text-center">
                  <User className="w-8 h-8 text-slate-300 mb-2" />
                  <div className="text-sm text-slate-500 mb-4">
                    No user assigned to this device
                  </div>
                  <button
                    onClick={(e) => openAssign(selectedDevice, e)}
                    className="px-4 py-2 bg-blue-100 text-blue-700 rounded-lg text-sm font-medium hover:bg-blue-200"
                  >
                    Assign a user now
                  </button>
                </div>
              )}
            </Section>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Connected Sensors */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 h-full">
                <div className="flex items-center gap-3 mb-4">
                  <div className="p-2 bg-emerald-50 rounded-lg text-emerald-600">
                    <Activity className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900">
                      Connected Sensors
                    </h4>
                    <p className="text-xs text-emerald-600 font-medium">
                      1 sensors active
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-white border border-slate-200 rounded-lg flex items-center justify-center">
                        <Activity className="w-4 h-4 text-slate-400" />
                      </div>
                      <div>
                        <div className="font-bold text-xs text-slate-900">
                          Motion-D4-01
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Sensor #1
                        </div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 bg-emerald-500 text-white rounded-full text-[10px] font-bold">
                      Active
                    </span>
                  </div>
                </div>
              </div>

              {/* Recent Activity */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 h-full">
                <div className="flex items-center gap-3 mb-4">
                  <div className="p-2 bg-orange-50 rounded-lg text-orange-600">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900">
                      Recent Activity
                    </h4>
                    <p className="text-xs text-orange-600 font-medium">
                      Status history
                    </p>
                  </div>
                </div>
                <div className="space-y-4">
                  <TimelineItem
                    icon={Wifi}
                    color="bg-emerald-500"
                    title="Device came online"
                    time={selectedDevice.lastSeen || "Recently"}
                    bg="bg-emerald-50"
                  />
                  {selectedDevice.createdAt && (
                    <TimelineItem
                      icon={CheckCircle}
                      color="bg-blue-500"
                      title="Device Registered"
                      time={new Date(selectedDevice.createdAt * 1000).toLocaleString()}
                      bg="bg-blue-50"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
          <div className="flex justify-between items-center mt-8 pt-4 border-t border-slate-100">
            <div className="text-xs text-slate-500 bg-slate-100 px-3 py-1 rounded-full font-medium">
              Device ID:{" "}
              <span className="text-slate-900 font-bold">
                {getDevicePublicId(selectedDevice)}
              </span>
            </div>
            <button
              onClick={closeModal}
              className="px-6 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
            >
              Close
            </button>
          </div>
        </ModalLayout>
      )}

      {/* 3. Edit Device Modal */}
      {activeModal === "edit" && selectedDevice && (
        <ModalLayout
          title="Edit Device"
          subtitle="Update device information and configuration"
          onClose={closeModal}
        >
          <div className="space-y-6">
            <InfoBanner
              icon={Settings}
              title="Update Device Configuration"
              desc={`Editing device: ${selectedDevice.name}`}
            />

            <Section
              title="Basic Information"
              subtitle="Device identification and type"
              icon={Smartphone}
            >
              <div className="grid grid-cols-2 gap-4">
                <Input label="Device ID" value={newDeviceData.deviceId} disabled />
                <Input 
                  label="Device Name" 
                  value={newDeviceData.name}
                  onChange={(e) => setNewDeviceData({ ...newDeviceData, name: e.target.value })}
                />
                <div className="col-span-2">
                  <Input
                    label="Device Type"
                    value={newDeviceData.type}
                    disabled
                    className="bg-slate-50 text-slate-500"
                  />
                </div>
              </div>
            </Section>

            <Section
              title="Technical Details"
              subtitle="Network and firmware information"
              icon={Settings}
              iconColor="text-purple-500 bg-purple-50"
            >
              <Input
                label="IP Address"
                value={newDeviceData.ip || ""}
                onChange={(e) => setNewDeviceData({ ...newDeviceData, ip: e.target.value })}
                className="mb-4"
              />
              <Input
                label="Firmware Version"
                value={newDeviceData.firmware || ""}
                onChange={(e) => setNewDeviceData({ ...newDeviceData, firmware: e.target.value })}
              />
            </Section>

            <Section
              title="Status Configuration"
              subtitle="Set the initial device status"
              icon={Activity}
              iconColor="text-emerald-600 bg-emerald-50"
            >
              <div className="flex items-center justify-between p-4 border border-slate-100 rounded-xl bg-slate-50/50">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-emerald-50 rounded-full text-emerald-600">
                    <Wifi className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      Device Status
                    </div>
                    <div className="text-xs text-slate-500">
                      Currently set as{" "}
                      <span className="font-bold text-emerald-600">{newDeviceData.status}</span>
                    </div>
                  </div>
                </div>
                <ToggleSwitch 
                  checked={newDeviceData.status === "Online"}
                  onChange={(checked) => setNewDeviceData({ ...newDeviceData, status: checked ? "Online" : "Offline" })}
                />
              </div>
            </Section>
          </div>

          <div className="flex justify-between items-center mt-8 pt-4 border-t border-slate-100">
            <div className="text-sm text-slate-500">
              Changes will be applied immediately
            </div>
            <div className="flex gap-3">
              <button
                onClick={closeModal}
                className="px-6 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button 
                onClick={handleUpdateDevice}
                disabled={isLoading}
                className="px-6 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                {isLoading ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </ModalLayout>
      )}

      {/* 4. Assign User Modal */}
      {activeModal === "assign" && selectedDevice && (
        <ModalLayout
          title="Assign Device to User"
          subtitle={`Select a user to assign ${selectedDevice.name}`}
          onClose={closeModal}
        >
          <div className="space-y-6">
            <InfoBanner
              icon={User}
              title="Device Information"
              desc="This device will be assigned to the selected user"
              iconClass="bg-blue-600"
            />

            {/* Device Summary */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center gap-4 shadow-sm">
              <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center text-white shrink-0">
                <Smartphone className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900">
                  {selectedDevice.name}
                </h4>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-medium">
                    {getDevicePublicId(selectedDevice)}
                  </span>
                  <span className="text-xs text-slate-400">•</span>
                  <span className="text-xs text-slate-500">
                    {selectedDevice.type}
                  </span>
                  <span className="text-xs text-slate-400">•</span>
                  <span className="text-xs text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded font-medium flex items-center gap-1">
                    <Wifi className="w-3 h-3" /> {selectedDevice.status}
                  </span>
                </div>
              </div>
            </div>

            <Section
              title="Search Users"
              subtitle="Find users by name or email address"
              icon={Search}
              iconColor="text-purple-500 bg-purple-50"
            >
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search users by name or email..."
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
            </Section>

            <Section
              title="Available Users"
              subtitle={`${users.length} users found`}
              icon={User}
              iconColor="text-emerald-500 bg-emerald-50"
            >
              <div className="space-y-3 mt-4">
                {users.map((user) => (
                  <button
                    key={user.id}
                    onClick={() => setSelectedUserForAssign(user)}
                    className={`w-full p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                      selectedUserForAssign?.id === user.id 
                        ? "bg-blue-50 border-blue-200 ring-1 ring-blue-200" 
                        : "bg-white border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <div
                        className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                          selectedUserForAssign?.id === user.id ? "border-blue-600 bg-white" : "border-slate-300"
                        }`}
                      >
                        {selectedUserForAssign?.id === user.id && (
                          <div className="w-3 h-3 bg-blue-600 rounded-full"></div>
                        )}
                      </div>
                      <div
                        className={`w-10 h-10 rounded-full ${user.color || "bg-blue-600"} text-white flex items-center justify-center font-bold text-sm`}
                      >
                        {toText(user.initials, "UN")}
                      </div>
                      <div className="text-left">
                        <div className="font-bold text-sm text-slate-900">
                          {toText(user.name, "Unknown User")}
                        </div>
                        <div className="text-xs text-slate-500">
                          {toText(user.email, "")}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="px-3 py-1 bg-slate-50 text-slate-600 rounded-full text-xs border border-slate-200 font-medium">
                        {user.role}
                      </span>
                      {selectedUserForAssign?.id === user.id && (
                        <div className="w-6 h-6 bg-blue-600 rounded-full flex items-center justify-center text-white">
                          <Check className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </Section>
          </div>

          <div className="flex justify-between items-center mt-8 pt-4 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
                <Check className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-xs text-slate-900">
                  {selectedUserForAssign?.name || "User selected"}
                </div>
                <div className="text-[10px] text-slate-500">
                  Ready to assign device
                </div>
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={closeModal}
                className="px-6 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button 
                onClick={handleAssignDevice}
                disabled={isLoading || !selectedUserForAssign}
                className="px-6 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
              >
                <User className="w-4 h-4" /> {isLoading ? "Assigning..." : "Confirm Assignment"}
              </button>
            </div>
          </div>
        </ModalLayout>
      )}
    </div>
    </>
  );
}

// --- Helper Components ---

function StatCard({ label, value, color = "text-slate-900" }) {
  return (
    <div className="p-6 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between h-32">
      <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
        {label}
      </div>
      <div className={`text-5xl font-bold ${color}`}>{value}</div>
    </div>
  );
}

function FilterButton({ label, options = [], isOpen = false, onClick, onSelect }) {
  return (
    <div className="relative">
      <button
        onClick={onClick}
        className="px-6 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-white transition-colors flex items-center gap-2"
      >
        {label}
        <ChevronDown
          className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>
      {isOpen && options.length > 0 && (
        <div className="absolute top-full left-0 mt-2 bg-white border border-slate-100 rounded-xl shadow-xl z-10 min-w-max overflow-hidden">
          {options.map((option) => (
            <button
              key={option}
              onClick={(e) => {
                e.stopPropagation();
                onSelect?.(option);
              }}
              className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 border-b border-slate-100 last:border-b-0 transition-colors"
            >
              {option}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ActionMenu({ isOpen, onToggle, onAction }) {
  return (
    <div className="relative">
      <button
        onClick={onToggle}
        className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-400 hover:text-slate-600"
      >
        <MoreVertical className="w-5 h-5" />
      </button>
      {isOpen && (
        <div className="absolute top-full right-0 mt-2 bg-white border border-slate-100 rounded-xl shadow-xl z-20 min-w-max overflow-hidden">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAction("details");
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3 border-b border-slate-100"
          >
            <Eye className="w-4 h-4" /> View Details
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAction("edit");
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3 border-b border-slate-100"
          >
            <Edit className="w-4 h-4" /> Edit Device
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAction("assign");
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3 border-b border-slate-100"
          >
            <UserPlus className="w-4 h-4" /> Assign User
          </button>
          <div className="border-b border-slate-100"></div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAction("remove");
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-slate-50 flex items-center gap-3"
          >
            <Trash className="w-4 h-4" /> Remove Device
          </button>
        </div>
      )}
    </div>
  );
}

function ProfileMenu({ isOpen, onClick }) {
  return (
    <div className="relative">
      <button
        onClick={onClick}
        className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-white font-bold text-sm hover:bg-blue-700 transition-colors"
      >
        AU
      </button>
      {isOpen && (
        <div className="absolute top-full right-0 mt-2 bg-white border border-slate-100 rounded-xl shadow-xl z-20 min-w-[220px] overflow-hidden">
          {/* Header Section */}
          <div className="px-4 py-3 border-b border-slate-100">
            <div className="font-bold text-sm text-slate-900">Admin User</div>
            <div className="text-xs text-slate-500 mt-1">
              admin@ipredict.com
            </div>
          </div>

          {/* Menu Items */}
          <button
            onClick={(e) => {
              e.stopPropagation();
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3 border-b border-slate-100"
          >
            <User className="w-4 h-4" /> Profile Settings
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3 border-b border-slate-100"
          >
            <Settings className="w-4 h-4" /> Account Preferences
          </button>

          {/* Separator */}
          <div className="border-b border-slate-100"></div>

          {/* Logout */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              alert("Logout");
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-slate-50 flex items-center gap-3"
          >
            <LogOut className="w-4 h-4" /> Logout
          </button>
        </div>
      )}
    </div>
  );
}

function ModalLayout({ title, subtitle, onClose, children }) {
  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-8 py-6 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-2xl font-bold text-slate-900">{title}</h3>
            <p className="text-sm text-slate-500 mt-1">{subtitle}</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-slate-100 rounded-full transition-colors border border-transparent hover:border-slate-200"
          >
            <X className="w-6 h-6 text-slate-400" />
          </button>
        </div>
        {/* Scrollable Content */}
        <div className="p-8 overflow-y-auto flex-1 bg-white rounded-b-3xl">
          {children}
        </div>
      </div>
    </div>
  );
}

function InfoBanner({ icon: _Icon, title, desc, iconClass = "bg-blue-600" }) {
  return (
    <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-sm flex items-center gap-4 mb-6">
      <div
        className={`w-14 h-14 ${iconClass} rounded-xl flex items-center justify-center text-white shrink-0 shadow-lg shadow-blue-100`}
      >
        {React.createElement(_Icon, { className: "w-7 h-7" })}
      </div>
      <div>
        <h4 className="font-bold text-lg text-slate-900">{title}</h4>
        <p className="text-sm text-slate-500">{desc}</p>
      </div>
    </div>
  );
}

function Section({
  title,
  subtitle,
  icon: _Icon,
  iconColor = "text-blue-600 bg-blue-50",
  children,
}) {
  return (
    <div className="border border-slate-200 rounded-2xl p-6 relative">
      <div className="flex items-center gap-3 mb-6">
          {_Icon && (
          <div
            className={`w-10 h-10 rounded-xl ${iconColor} flex items-center justify-center`}
          >
              {React.createElement(_Icon, { className: "w-5 h-5" })}
          </div>
        )}
        <div>
          <h4 className="font-bold text-slate-900">{title}</h4>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

function Input({ label, placeholder, value, disabled, subtitle, className, onChange }) {
  const inputId = useId();
  return (
    <div className={className}>
      <label htmlFor={inputId} className="block text-sm font-semibold text-slate-700 mb-2">
        {label}
      </label>
      <input
        id={inputId}
        type="text"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        disabled={disabled}
        className={`w-full border border-slate-200 rounded-lg py-3 px-4 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm ${disabled ? "bg-slate-50 text-slate-500 cursor-not-allowed" : "bg-white text-slate-900"}`}
      />
      {subtitle && (
        <div className="text-[10px] text-slate-400 mt-1">{subtitle}</div>
      )}
    </div>
  );
}

function ToggleSwitch({ checked, onChange }) {
  return (
    <label className="relative inline-flex items-center cursor-pointer">
      <span className="sr-only">Toggle</span>
      <input
        type="checkbox"
        className="sr-only peer"
        checked={checked}
        onChange={(e) => onChange?.(e.target.checked)}
      />
      <div className="w-14 h-7 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-emerald-500"></div>
    </label>
  );
}

function DetailBox({
  label,
  value,
  icon: _Icon,
  valueColor = "text-slate-900",
}) {
  return (
    <div className="p-3 border border-slate-200 rounded-xl bg-white hover:bg-slate-50 transition-colors">
      <div className="flex items-center gap-2 mb-1 text-slate-500">
        {React.createElement(_Icon, { className: "w-3.5 h-3.5" })}
        <span className="text-[10px] font-bold uppercase tracking-wider">
          {label}
        </span>
      </div>
      <div className={`font-semibold text-sm ${valueColor}`}>{value}</div>
    </div>
  );
}

function TimelineItem({
  icon: _Icon,
  color,
  title,
  time,
  bg,
  iconColor = "text-white",
}) {
  return (
    <div
      className={`flex items-center gap-3 p-3 rounded-xl border border-transparent hover:border-slate-200 hover:bg-slate-50 transition-all ${bg}`}
    >
      <div
        className={`w-10 h-10 rounded-full ${color} flex items-center justify-center shrink-0 shadow-sm`}
      >
          {React.createElement(_Icon, { className: `w-5 h-5 ${iconColor}` })}
      </div>
      <div>
        <div
          className={`font-bold text-xs ${title === "Alert triggered" ? "text-orange-700" : "text-slate-700"}`}
        >
          {title}
        </div>
        <div className="text-[10px] text-slate-500 flex items-center gap-1">
          <Clock className="w-3 h-3" /> {time}
        </div>
      </div>
    </div>
  );
}

// SECURITY FIX: Reusable React confirmation modal — replaces window.confirm().
// window.confirm() is synchronous, blocks the thread, and can be suppressed by extensions.
function ConfirmActionModal({ title, message, confirmLabel = 'Confirm', tone = 'danger', onCancel, onConfirm }) {
  const isDanger = tone === 'danger';
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 animate-fadeIn">
        <div className="flex items-center gap-3 mb-4">
          <div className={`w-10 h-10 rounded-full flex items-center justify-center ${isDanger ? 'bg-red-100' : 'bg-blue-100'}`}>
            <AlertTriangle className={`w-5 h-5 ${isDanger ? 'text-red-600' : 'text-blue-600'}`} />
          </div>
          <h3 className="text-lg font-bold text-slate-900">{title}</h3>
        </div>
        <p className="text-slate-600 text-sm mb-6">{message}</p>
        <div className="flex gap-3 justify-end">
          <button
            onClick={onCancel}
            className="px-5 py-2.5 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className={`px-5 py-2.5 rounded-xl text-sm font-medium text-white ${isDanger ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

StatCard.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  color: PropTypes.string,
};

FilterButton.propTypes = {
  label: PropTypes.string.isRequired,
  options: PropTypes.arrayOf(PropTypes.string).isRequired,
  isOpen: PropTypes.bool.isRequired,
  onClick: PropTypes.func.isRequired,
  onSelect: PropTypes.func.isRequired,
};

ActionMenu.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onToggle: PropTypes.func.isRequired,
  onAction: PropTypes.func.isRequired,
};

ProfileMenu.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClick: PropTypes.func.isRequired,
};

ModalLayout.propTypes = {
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string.isRequired,
  onClose: PropTypes.func.isRequired,
  children: PropTypes.node.isRequired,
};

InfoBanner.propTypes = {
  icon: PropTypes.elementType.isRequired,
  title: PropTypes.string.isRequired,
  desc: PropTypes.string.isRequired,
  iconClass: PropTypes.string,
};

Section.propTypes = {
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string,
  icon: PropTypes.elementType,
  iconColor: PropTypes.string,
  children: PropTypes.node.isRequired,
};

Input.propTypes = {
  label: PropTypes.string.isRequired,
  placeholder: PropTypes.string,
  value: PropTypes.string,
  disabled: PropTypes.bool,
  subtitle: PropTypes.string,
  className: PropTypes.string,
  onChange: PropTypes.func,
};

ToggleSwitch.propTypes = {
  checked: PropTypes.bool.isRequired,
  onChange: PropTypes.func.isRequired,
};

DetailBox.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  icon: PropTypes.elementType.isRequired,
  valueColor: PropTypes.string,
};

TimelineItem.propTypes = {
  icon: PropTypes.elementType.isRequired,
  color: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  time: PropTypes.string.isRequired,
  bg: PropTypes.string.isRequired,
  iconColor: PropTypes.string,
};

ConfirmActionModal.propTypes = {
  title: PropTypes.string.isRequired,
  message: PropTypes.string.isRequired,
  confirmLabel: PropTypes.string,
  tone: PropTypes.string,
  onCancel: PropTypes.func.isRequired,
  onConfirm: PropTypes.func.isRequired,
};

export default Devices;
