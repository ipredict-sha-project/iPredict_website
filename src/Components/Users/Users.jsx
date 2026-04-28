import React, { useState, useEffect, useMemo } from "react";
import {
  Search,
  ChevronDown,
  Plus,
  User,
  Mail,
  Shield,
  Smartphone,
  MoreVertical,
  X,
  CheckCircle,
  Key,
  Activity,
  Calendar,
  Check,
  RefreshCcw,
  Monitor,
  Radio,
  Laptop,
  Eye,
  Edit,
  Ban,
  LogOut,
  AlertTriangle,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import { sendPasswordResetEmail } from "firebase/auth";
import { useNavigate } from "react-router-dom";
import { useData } from "../../context/DataContext";
import { useAuth } from "../../context/AuthContext";
import { auth } from "../../firebase";
import { resolvePresenceEmoji } from "../../utils/presenceStatus";

// Mock data removed in favor of DataContext

const USERS_PER_PAGE = 10;
const USER_ONLINE_GRACE_SECONDS = Number(import.meta.env.VITE_USER_ONLINE_GRACE_SECONDS || 120);

const generateTemporaryPassword = (length = 12) => {
  // SECURITY FIX: Use crypto.getRandomValues() instead of Math.random().
  // Rejection sampling avoids modulo bias: only accept values < floor(256 / charsetLen) * charsetLen.
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const charsLen = chars.length; // 63
  const limit = Math.floor(256 / charsLen) * charsLen; // 252 — no bias below this
  let password = '';

  while (password.length < length) {
    const buf = new Uint8Array(length * 2); // oversample to reduce loops
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && password.length < length; i++) {
      if (buf[i] < limit) {
        password += chars[buf[i] % charsLen];
      }
      // Values >= limit are discarded (rejection sampling)
    }
  }

  return password;
};

function Users() {
  const { users, devices, activities = [], createAdmin, updateUser, updateDevice, removeUser } = useData();
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const canCreateUsers = ["Admin", "Super Admin"].includes(currentUser?.role);
  const canCreateAdmins = currentUser?.role === "Super Admin";
  const canDeleteUsers = currentUser?.role === "Super Admin";

  // Modal States
  const [activeModal, setActiveModal] = useState(null); // 'add', 'edit', 'details', 'manage_devices'
  const [selectedUser, setSelectedUser] = useState(null);

  // Dropdown States
  const [activeDropdown, setActiveDropdown] = useState(null); // 'role', 'status', 'sort', 'profile'
  const [activeRowMenu, setActiveRowMenu] = useState(null); // Track which row's menu is open
  const [creatingUser, setCreatingUser] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");
  const [avatarLoadErrors, setAvatarLoadErrors] = useState({});
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState("Admin");
  const [autoGeneratePassword, setAutoGeneratePassword] = useState(true);
  const [forcePasswordReset, setForcePasswordReset] = useState(false);
  const [newUserLoginOtpEnabled, setNewUserLoginOtpEnabled] = useState(true);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("All Roles");
  const [statusFilter, setStatusFilter] = useState("All Status");
  const [currentPage, setCurrentPage] = useState(1);

  // Edit User States
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("Admin");
  const [editStatus, setEditStatus] = useState("Active");
  const [savingUser, setSavingUser] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [deviceSearchQuery, setDeviceSearchQuery] = useState("");
  const [deviceAssigningId, setDeviceAssigningId] = useState("");
  const [toast, setToast] = useState(null);
  const [deleteTargetUser, setDeleteTargetUser] = useState(null);

  const showToast = (message, tone = "success") => {
    setToast({ message: String(message || "Done"), tone });
  };

  const getUserPresenceEmoji = (user) =>
    resolvePresenceEmoji({
      presenceEmoji: user?.presenceEmoji,
      presenceStatus: user?.presenceStatus,
      isOnline: user?.isOnline,
      status: user?.status,
      verificationPending: user?.verificationPending,
    });

  const toMillis = (value) => {
    const numeric = Number(value || 0);
    if (!numeric) return 0;
    return numeric > 1e12 ? numeric : numeric * 1000;
  };

  const getRelativeTime = (value) => {
    const time = toMillis(value);
    if (!time) return "Unknown";

    const diff = Math.max(0, Math.floor((Date.now() - time) / 1000));
    if (diff < 60) return `${diff} sec ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
    return `${Math.floor(diff / 86400)} days ago`;
  };

  const isUserOnlineNow = (user) => {
    if (!user) return false;

    const normalizedStatus = String(user?.status || "").trim().toLowerCase();
    const isPending = Boolean(user?.verificationPending) || normalizedStatus === "pending verification";
    const isDisabled = normalizedStatus === "disabled";

    if (isPending || isDisabled) {
      return false;
    }

    if (user?.isOnline === true) {
      return true;
    }

    const lastActiveMillis = toMillis(user?.lastActive);
    if (!lastActiveMillis) {
      return false;
    }

    return (Date.now() - lastActiveMillis) <= (USER_ONLINE_GRACE_SECONDS * 1000);
  };

  const getAssignedUserId = (device) => {
    if (!device?.assignedTo) return "";
    if (typeof device.assignedTo === "string") return device.assignedTo;
    return device.assignedTo?.id || device.assignedTo?.uid || "";
  };

  const getUserDeviceList = (user) => {
    if (!user?.id) return [];
    return devices.filter((device) => getAssignedUserId(device) === user.id);
  };

  const getUserActivityList = (user) => {
    if (!user) return [];
    const userId = String(user.id || "").toLowerCase();
    const userEmail = String(user.email || "").toLowerCase();
    const userName = String(user.name || "").toLowerCase();

    return activities
      .filter((activity) => {
        const actor = String(activity?.user || "").toLowerCase();
        const message = String(activity?.message || "").toLowerCase();
        return (
          (userEmail && (actor.includes(userEmail) || message.includes(userEmail))) ||
          (userName && (actor.includes(userName) || message.includes(userName))) ||
          (userId && message.includes(userId))
        );
      })
      .slice(0, 8);
  };

  const toggleDeviceAssignment = async (user, device) => {
    if (!user?.id || !device?.id || !updateDevice) return;

    const currentlyAssignedUserId = getAssignedUserId(device);
    const willAssignToSelectedUser = currentlyAssignedUserId !== user.id;

    setDeviceAssigningId(device.id);
    try {
      await updateDevice(device.id, {
        assignedTo: willAssignToSelectedUser
          ? {
              id: user.id,
              name: user.name,
              initials: user.initials,
              color: user.color,
            }
          : null,
      });
    } catch (error) {
      showToast(error?.message || "Unable to update device assignment.", "error");
    } finally {
      setDeviceAssigningId("");
    }
  };

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = () => {
      setActiveDropdown(null);
      setActiveRowMenu(null);
    };
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  // Computed filtered users
  const filteredUsers = users.filter((u) => {
    const q = searchQuery.toLowerCase();
    const effectiveStatus = u.verificationPending ? "Pending Verification" : (u.status || "Active");
    const matchSearch =
      q === "" ||
      u.name?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q);
    const matchRole = roleFilter === "All Roles" || u.role === roleFilter;
    const matchStatus = statusFilter === "All Status" || effectiveStatus === statusFilter;
    return matchSearch && matchRole && matchStatus;
  });

  const userStats = useMemo(() => {
    return users.reduce(
      (acc, user) => {
        const normalizedStatus = String(user?.status || "Active").trim().toLowerCase();
        const normalizedRole = String(user?.role || "").trim().toLowerCase();
        const isPending = Boolean(user?.verificationPending) || normalizedStatus === "pending verification";
        const isDisabled = normalizedStatus === "disabled";
        const isActiveAccount = !isPending && !isDisabled;
        const isOnlineNow = isActiveAccount && isUserOnlineNow(user);
        const isAdminRole = normalizedRole === "admin" || normalizedRole === "super admin";
        const isEndUserRole = normalizedRole === "user";

        acc.totalAccounts += 1;
        if (isEndUserRole) acc.totalUsers += 1;
        if (isPending) acc.pending += 1;
        if (isOnlineNow) acc.activeNow += 1;
        if (isActiveAccount && !isOnlineNow) acc.offlineNow += 1;
        if (isDisabled) acc.disabled += 1;
        if (isAdminRole) acc.admins += 1;
        if (isAdminRole && isActiveAccount && !isOnlineNow) acc.offlineAdmins += 1;

        return acc;
      },
      { totalUsers: 0, totalAccounts: 0, activeNow: 0, offlineNow: 0, pending: 0, disabled: 0, admins: 0, offlineAdmins: 0 },
    );
  }, [users]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / USERS_PER_PAGE));
  const startIndex = (currentPage - 1) * USERS_PER_PAGE;
  const paginatedUsers = filteredUsers.slice(startIndex, startIndex + USERS_PER_PAGE);
  const selectedUserDevices = selectedUser ? getUserDeviceList(selectedUser) : [];
  const selectedUserActivities = selectedUser ? getUserActivityList(selectedUser) : [];

  const manageDevicesList = selectedUser
    ? devices.filter((device) => {
        const query = deviceSearchQuery.trim().toLowerCase();
        if (!query) return true;
        return (
          String(device?.name || "").toLowerCase().includes(query) ||
          String(device?.type || "").toLowerCase().includes(query) ||
          String(device?.id || "").toLowerCase().includes(query)
        );
      })
    : [];

  const unassignedDevicesCount = devices.filter((device) => !getAssignedUserId(device)).length;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, roleFilter, statusFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  useEffect(() => {
    if (!toast) {
      return undefined;
    }

    const timeoutId = globalThis.setTimeout(() => {
      setToast(null);
    }, 2600);

    return () => globalThis.clearTimeout(timeoutId);
  }, [toast]);

  // Handlers
  const openAddUser = () => {
    if (!canCreateUsers) {
      return;
    }
    setCreateError("");
    setCreateSuccess("");
    setNewUserName("");
    setNewUserEmail("");
    setAutoGeneratePassword(true);
    setForcePasswordReset(false);
    setNewUserLoginOtpEnabled(true);
    setNewUserPassword(generateTemporaryPassword());
    setNewUserRole(canCreateAdmins ? "Admin" : "User");
    setActiveModal("add");
  };

  const openUserDetails = (user) => {
    setSelectedUser(user);
    setActiveModal("details");
  };

  const openEditUser = (user) => {
    setSelectedUser(user);
    setEditName(user.name || "");
    setEditRole(user.role || "Admin");
    setEditStatus(user.status || "Active");
    setSaveError("");
    setActiveModal("edit");
  };

  const openManageDevices = (user) => {
    setSelectedUser(user);
    setDeviceSearchQuery("");
    setActiveModal("manage_devices");
  };

  const closeModal = () => {
    setDeviceSearchQuery("");
    setActiveModal(null);
  };

  const handleToggleAutoGeneratePassword = (enabled) => {
    setAutoGeneratePassword(Boolean(enabled));

    if (enabled) {
      setNewUserPassword(generateTemporaryPassword());
      return;
    }

    setNewUserPassword("");
  };

  const handleRegeneratePassword = () => {
    setNewUserPassword(generateTemporaryPassword());
  };

  const handleCreateUser = async () => {
    setCreateError("");
    setCreateSuccess("");

    if (!canCreateUsers) {
      setCreateError("You do not have permission to create user accounts.");
      return;
    }

    if (!canCreateAdmins && newUserRole !== "User") {
      setCreateError("Only Super Admin can create privileged roles. Admin can create User accounts only.");
      return;
    }

    if (!newUserName || !newUserEmail || !newUserPassword) {
      setCreateError("Please fill name, email, and password.");
      return;
    }

    if (newUserPassword.length < 6) {
      setCreateError("Password must be at least 6 characters.");
      return;
    }

    try {
      setCreatingUser(true);
      const result = await createAdmin({
        name: newUserName,
        email: newUserEmail,
        password: newUserPassword,
        role: newUserRole,
        loginOtpEnabled: newUserLoginOtpEnabled,
        forcePasswordReset,
      });
      const accountLabel = newUserRole === "User" ? "User" : "Admin";
      setCreateSuccess(
        result?.verificationSent
          ? `${accountLabel} account created for ${newUserEmail}. Verification email sent.`
          : `${accountLabel} account created for ${newUserEmail}. Verification email could not be sent.`,
      );
      setTimeout(() => {
        closeModal();
      }, 900);
    } catch (error) {
      if (error?.code === "auth/email-already-in-use") {
        setCreateError("This email is already used by another account.");
      } else if (error?.code === "auth/invalid-email") {
        setCreateError("Please enter a valid email address.");
      } else if (error?.code === "auth/weak-password") {
        setCreateError("Weak password. Use at least 6 characters.");
      } else {
        setCreateError("Unable to create user right now. Try again.");
      }
    } finally {
      setCreatingUser(false);
    }
  };

  const handleSaveUser = async () => {
    if (!selectedUser) return;
    setSavingUser(true);
    setSaveError("");
    try {
      await updateUser(selectedUser.id, {
        name: editName,
        role: editRole,
        status: editStatus,
        initials: editName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || 'AD',
      });
      closeModal();
    } catch (err) {
      setSaveError(err?.message || "Failed to save changes.");
    } finally {
      setSavingUser(false);
    }
  };

  const handleDisableUser = async (user) => {
    try {
      const newStatus = user.status === "Active" ? "Disabled" : "Active";
      await updateUser(user.id, { status: newStatus });
      showToast(`User ${newStatus === "Disabled" ? "disabled" : "enabled"} successfully.`);
    } catch (err) {
      console.error("Failed to update user status:", err);
      showToast(err?.message || "Failed to update user status.", "error");
    }
  };

  const handleResetPassword = async (user) => {
    try {
      if (!user?.email) {
        throw new Error("User email is missing.");
      }

      await sendPasswordResetEmail(auth, user.email);
      showToast(`Password reset email sent to ${user.email}`);
    } catch (err) {
      console.error("Failed to send password reset email:", err);
      showToast(err?.message || "Failed to send password reset email.", "error");
    }
  };

  const handleDeleteUser = async (user) => {
    if (!user?.id || !removeUser) {
      return;
    }

    setDeleteTargetUser(user);
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTargetUser?.id || !removeUser) {
      setDeleteTargetUser(null);
      return;
    }

    try {
      await removeUser(deleteTargetUser.id);
      showToast("User deleted successfully.");
    } catch (error) {
      showToast(error?.message || "Unable to delete this user.", "error");
    } finally {
      setDeleteTargetUser(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 relative motion-fade-up">
      {/* --- Main Content --- */}
      <main className="max-w-[1600px] mx-auto px-6 py-8 pb-32">
        <div className="flex justify-between items-start mb-8">
          <div>
            <h2 className="text-3xl font-bold text-slate-900">Users</h2>
            <p className="text-slate-500 mt-1">
              Manage user accounts, roles, and device access
            </p>
          </div>
          <div className="flex items-center gap-4">
            {(canCreateAdmins || canCreateUsers) && (
              <>
                {canCreateAdmins && (
                  <button
                    onClick={() => navigate("/create-admin")}
                    title="Open the dedicated create admin page"
                    className="flex items-center gap-2 font-medium px-4 py-2.5 rounded-lg border transition-colors border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100"
                  >
                    <Shield className="w-5 h-5" /> Create Admin Page
                  </button>
                )}
                <button
                  onClick={openAddUser}
                  title="Create a new user account"
                  className="flex items-center gap-2 text-white font-medium px-4 py-2.5 rounded-lg shadow-sm transition-colors bg-blue-600 hover:bg-blue-700 shadow-blue-200"
                >
                  <Plus className="w-5 h-5" /> Add User
                </button>
              </>
            )}

          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-8 gap-6 mb-8">
          <StatCard label="TOTAL USERS" value={userStats.totalUsers.toString()} />
          <StatCard label="TOTAL ACCOUNTS" value={userStats.totalAccounts.toString()} color="text-slate-700" />
          <StatCard label="ACTIVE NOW" value={userStats.activeNow.toString()} color="text-emerald-500" />
          <StatCard label="OFFLINE NOW" value={userStats.offlineNow.toString()} color="text-slate-500" />
          <StatCard label="OFFLINE ADMINS" value={userStats.offlineAdmins.toString()} color="text-indigo-600" />
          <StatCard label="PENDING VERIFY" value={userStats.pending.toString()} color="text-amber-500" />
          <StatCard label="DISABLED USERS" value={userStats.disabled.toString()} color="text-slate-400" />
          <StatCard label="ADMIN TEAM" value={userStats.admins.toString()} color="text-purple-600" />
        </div>

        {/* Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 mb-6 flex flex-wrap gap-4 items-center justify-between">
          <div className="relative flex-1 min-w-[300px]">
            <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search users by name or email"
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <div className="flex gap-4">
            <FilterButton
              label={roleFilter}
              options={["All Roles", "Admin", "User", "Technician", "Viewer"]}
              isOpen={activeDropdown === "role"}
              onClick={(e) => {
                e.stopPropagation();
                setActiveDropdown(activeDropdown === "role" ? null : "role");
              }}
              onSelect={(val) => { setRoleFilter(val); setActiveDropdown(null); }}
            />
            <FilterButton
              label={statusFilter}
              options={["All Status", "Active", "Pending Verification", "Disabled"]}
              isOpen={activeDropdown === "status"}
              onClick={(e) => {
                e.stopPropagation();
                setActiveDropdown(activeDropdown === "status" ? null : "status");
              }}
              onSelect={(val) => { setStatusFilter(val); setActiveDropdown(null); }}
            />
            {(searchQuery || roleFilter !== "All Roles" || statusFilter !== "All Status") && (
              <button
                onClick={() => { setSearchQuery(""); setRoleFilter("All Roles"); setStatusFilter("All Status"); }}
                className="px-3 py-2 text-sm text-red-500 hover:bg-red-50 rounded-lg font-medium"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Users Table */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-visible shadow-sm">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="px-6 py-4">User Name</th>
                <th className="px-6 py-4">Email</th>
                <th className="px-6 py-4">Role</th>
                <th className="px-6 py-4 text-center">Assigned Devices</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-6 py-12 text-center text-slate-400">
                    No users match your search or filters
                  </td>
                </tr>
              ) : paginatedUsers.map((user, rowIndex) => (
                <tr
                  key={user.id}
                  onClick={() => openUserDetails(user)}
                  className={`hover:bg-slate-50 cursor-pointer transition-colors group ${activeRowMenu === user.id ? "relative z-40" : ""}`}
                  style={{ "--motion-delay": `${(startIndex + rowIndex) * 30}ms` }}
                >
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="relative shrink-0">
                        {user.photoUrl && !avatarLoadErrors[user.id] ? (
                          <img
                            src={user.photoUrl}
                            alt={`${user.name} avatar`}
                            className="w-10 h-10 rounded-full object-cover border border-slate-200"
                            onError={() =>
                              setAvatarLoadErrors((prev) => ({ ...prev, [user.id]: true }))
                            }
                          />
                        ) : (
                          <div
                            className={`w-10 h-10 rounded-full ${user.color} flex items-center justify-center text-white font-bold text-sm`}
                          >
                            {user.initials}
                          </div>
                        )}

                        <span
                          className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full border border-white bg-white/95 shadow-[0_2px_10px_rgba(15,23,42,0.18)] text-[11px] leading-none flex items-center justify-center"
                          title="Custom emoji status"
                        >
                          {getUserPresenceEmoji(user)}
                        </span>
                      </div>
                      <span className="font-bold text-slate-900 text-sm">
                        {user.name}
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-600">
                    {user.email}
                  </td>
                  <td className="px-6 py-4">
                    <RoleBadge role={user.role} />
                  </td>
                  <td className="px-6 py-4 text-center">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openUserDetails(user);
                      }}
                      className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium text-sm"
                    >
                      <Smartphone className="w-3.5 h-3.5" />{" "}
                      {user.assignedDevicesCount} devices
                    </button>
                  </td>
                  <td className="px-6 py-4">
                    <StatusBadge status={user.status} isOnline={isUserOnlineNow(user)} pendingVerification={user.verificationPending} />
                  </td>
                    <td className={`px-6 py-4 text-right relative ${activeRowMenu === user.id ? "z-50" : ""}`}>
                    <div className="inline-block">
                      <ActionMenu
                        user={user}
                          canCreateUsers={canCreateUsers}
                        canDeleteUsers={canDeleteUsers}
                        isOpen={activeRowMenu === user.id}
                        onToggle={(e) => {
                          e.stopPropagation();
                          setActiveRowMenu(
                            activeRowMenu === user.id ? null : user.id,
                          );
                        }}
                        onAction={(action) => {
                          setActiveRowMenu(null);
                          switch (action) {
                            case "details":
                              openUserDetails(user);
                              break;
                            case "edit":
                              openEditUser(user);
                              break;
                            case "add_user":
                              openAddUser();
                              break;
                            case "reset":
                              handleResetPassword(user);
                              break;
                            case "disable":
                              handleDisableUser(user);
                              break;
                            case "delete":
                              handleDeleteUser(user);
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
              Showing <span className="font-medium text-slate-900">{filteredUsers.length === 0 ? 0 : startIndex + 1}</span>
              -
              <span className="font-medium text-slate-900">{Math.min(startIndex + USERS_PER_PAGE, filteredUsers.length)}</span> of{" "}
              <span className="font-medium text-slate-900">{users.length}</span> users
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Previous
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium ${
                    currentPage === page
                      ? "bg-blue-600 text-white shadow-sm shadow-blue-200"
                      : "border border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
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

      {toast && (
        <ToastMessage
          tone={toast.tone}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {deleteTargetUser && (
        <ConfirmActionModal
          title="Delete User"
          message={`Delete user ${deleteTargetUser.name || deleteTargetUser.email || deleteTargetUser.id}? This action cannot be undone.`}
          confirmLabel="Delete"
          tone="danger"
          onCancel={() => setDeleteTargetUser(null)}
          onConfirm={handleConfirmDeleteUser}
        />
      )}

      {/* --- MODALS --- */}

      {/* 1. Add New User Modal */}
      {activeModal === "add" && (
        <ModalLayout
          title="Add New User"
          subtitle="Create a new user account with role and permissions"
          onClose={closeModal}
          footer={
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center text-blue-600">
                    <Plus className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-900">Create new user account</div>
                    <div className="text-xs text-slate-500">Account will be created in Firebase Authentication</div>
                  </div>
                </div>
                <div className="flex gap-3">
                  <button onClick={closeModal} className="px-6 py-2.5 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50">
                    Cancel
                  </button>
                  <button
                    onClick={handleCreateUser}
                    disabled={creatingUser}
                    className="px-6 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 shadow-lg shadow-blue-200 flex items-center gap-2 disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4" /> {creatingUser ? "Creating..." : "Create User"}
                  </button>
                </div>
              </div>
              {createError && (
                <div className="mt-3 p-3 rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm">
                  {createError}
                </div>
              )}
              {createSuccess && (
                <div className="mt-3 p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm">
                  {createSuccess}
                </div>
              )}
            </div>
          }
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-6 min-w-0">
              <Section title="Basic Information" subtitle="User account details" icon={User} iconColor="text-blue-600 bg-blue-50">
                <Input label="Full Name" placeholder="Enter full name" value={newUserName} onChange={(e) => setNewUserName(e.target.value)} />
                <Input label="Email Address" placeholder="user@ipredict.com" value={newUserEmail} onChange={(e) => setNewUserEmail(e.target.value)} type="email" />
                <Input
                  label="Temporary Password"
                  placeholder="At least 6 characters"
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  type="password"
                  readOnly={autoGeneratePassword}
                  helperText={autoGeneratePassword ? "Auto-generated password is enabled. Disable it to type manually." : "Set a secure temporary password for the new user."}
                />
                {autoGeneratePassword && (
                  <button
                    type="button"
                    onClick={handleRegeneratePassword}
                    className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    <RefreshCcw className="w-3.5 h-3.5" /> Regenerate Temporary Password
                  </button>
                )}
              </Section>

              <Section title="Password Settings" subtitle="Initial password configuration" icon={Key} iconColor="text-orange-500 bg-orange-50">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3 p-4 border border-slate-200 rounded-xl bg-slate-50/50">
                    <div>
                      <div className="font-bold text-sm text-slate-900">Auto-generate Password</div>
                      <div className="text-xs text-slate-500">System will create a secure temporary password</div>
                    </div>
                    <ToggleSwitch checked={autoGeneratePassword} onChange={handleToggleAutoGeneratePassword} />
                  </div>
                  <div className="flex items-start justify-between gap-3 p-4 border border-slate-200 rounded-xl bg-white">
                    <div>
                      <div className="font-bold text-sm text-slate-900">Force Password Reset</div>
                      <div className="text-xs text-slate-500">User must change password on first login</div>
                    </div>
                    <ToggleSwitch checked={forcePasswordReset} onChange={setForcePasswordReset} />
                  </div>
                </div>
              </Section>
            </div>

            <div className="space-y-6 min-w-0">
              <Section title="Role & Permissions" subtitle="Access level and status" icon={Shield} iconColor="text-purple-600 bg-purple-50">
                <label className="block text-sm font-semibold text-slate-700 mb-2">User Role</label>
                <div className="relative mb-6">
                  <select value={newUserRole} onChange={(e) => setNewUserRole(e.target.value)} className="w-full border border-slate-200 rounded-lg py-3 px-4 appearance-none bg-white text-slate-700 text-sm outline-none focus:ring-2 focus:ring-blue-500">
                    {canCreateAdmins && <option value="Admin">Admin</option>}
                    <option value="User">User</option>
                    {canCreateAdmins && <option value="Technician">Technician</option>}
                    {canCreateAdmins && <option value="Viewer">Viewer</option>}
                  </select>
                  <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                </div>
                <div className="p-4 border border-purple-100 bg-purple-50 rounded-xl mb-6 overflow-hidden">
                  <div className="flex items-center gap-2 mb-2 min-w-0">
                    <Shield className="w-4 h-4 text-purple-600 shrink-0" />
                    <span className="font-bold text-sm text-purple-900 break-words">
                      {newUserRole === "Admin"
                        ? "Administrator Access"
                        : newUserRole === "User"
                        ? "User Support Access"
                        : newUserRole === "Technician"
                        ? "Technician Access"
                        : "Viewer Access"}
                    </span>
                  </div>
                  <p className="text-xs text-purple-700 leading-relaxed break-words">
                    {newUserRole === "Admin"
                      ? "Full access to all system features, users, and devices."
                      : newUserRole === "User"
                      ? "Can sign in to the user portal and create/track support tickets."
                      : newUserRole === "Technician"
                      ? "Limited access to assigned devices and basic features."
                      : "Read-only access to system data and reports."}
                  </p>
                </div>
                <div className="pt-4 border-t border-slate-100">
                  <div className="flex justify-between items-center mb-2">
                    <div className="font-bold text-sm text-slate-900">Login Security</div>
                    <ToggleSwitch checked={newUserLoginOtpEnabled} onChange={setNewUserLoginOtpEnabled} />
                  </div>
                  <div className="text-xs text-slate-500 mb-3">Require email OTP challenge on first login</div>
                  <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold ${newUserLoginOtpEnabled ? "bg-emerald-50 border border-emerald-100 text-emerald-700" : "bg-amber-50 border border-amber-100 text-amber-700"}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${newUserLoginOtpEnabled ? "bg-emerald-500" : "bg-amber-500"}`}></span>
                    {newUserLoginOtpEnabled ? "Email OTP required on first login" : "Email OTP is disabled"}
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
                    Account activation is managed automatically after email verification.
                  </p>
                </div>
              </Section>
            </div>
          </div>
        </ModalLayout>
      )}

      {/* 2. User Details Modal */}
      {activeModal === "details" && selectedUser && (
        <ModalLayout
          title={selectedUser.name}
          subtitle={selectedUser.email}
          iconImage={selectedUser.photoUrl}
          iconLetter={selectedUser.initials}
          iconEmoji={getUserPresenceEmoji(selectedUser)}
          iconColor={selectedUser.color}
          onClose={closeModal}
        >
          <div className="flex flex-col h-full">
            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto mb-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left Column */}
                <div className="space-y-6">
                  <Section
                    title="User Information"
                    subtitle="Account details and role"
                    icon={User}
                    iconColor="text-blue-600 bg-blue-50"
                  >
                    <div className="space-y-4">
                      <div className="flex justify-between items-center py-2 border-b border-slate-50">
                        <div className="flex items-center gap-2 text-sm text-slate-500">
                          <Shield className="w-4 h-4" /> Role
                        </div>
                        <span className="px-3 py-1 bg-purple-50 text-purple-700 border border-purple-100 rounded-lg text-xs font-bold">
                          {selectedUser.role}
                        </span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-slate-50">
                        <div className="flex items-center gap-2 text-sm text-slate-500">
                          <Activity className="w-4 h-4" /> Status
                        </div>
                        <StatusBadge
                          status={selectedUser.status}
                          isOnline={isUserOnlineNow(selectedUser)}
                          pendingVerification={selectedUser.verificationPending}
                        />
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-slate-50">
                        <div className="flex items-center gap-2 text-sm text-slate-500">
                          <Monitor className="w-4 h-4" /> Last Login
                        </div>
                        <span className="text-sm font-bold text-slate-900">
                          {selectedUser.lastLogin}
                        </span>
                      </div>
                      <div className="flex justify-between items-center py-2">
                        <div className="flex items-center gap-2 text-sm text-slate-500">
                          <Calendar className="w-4 h-4" /> Created
                        </div>
                        <span className="text-sm font-bold text-slate-900">
                          {selectedUser.created}
                        </span>
                      </div>
                    </div>
                  </Section>

                  <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                    <div className="flex items-center gap-3 mb-6">
                      <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                        <Activity className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-900">
                          Recent Activity
                        </h4>
                        <p className="text-xs text-slate-500">
                          Latest user actions
                        </p>
                      </div>
                    </div>
                    <div className="space-y-6 relative pl-4 after:absolute after:top-2 after:bottom-2 after:left-[27px] after:w-0.5 after:bg-slate-100 max-h-[250px] overflow-y-auto">
                      {selectedUserActivities.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 px-4 py-4 text-xs text-slate-500">
                          No recent activity found for this user yet.
                        </div>
                      ) : (
                        selectedUserActivities.map((activity) => {
                          const normalizedType = String(activity?.type || "").toLowerCase();
                          const icon = normalizedType.includes("alert")
                            ? AlertTriangle
                            : normalizedType.includes("device")
                              ? Smartphone
                              : normalizedType.includes("login")
                                ? Monitor
                                : Activity;

                          const color = normalizedType.includes("failed") || normalizedType.includes("alert")
                            ? "bg-orange-100 text-orange-600"
                            : normalizedType.includes("device")
                              ? "bg-emerald-100 text-emerald-600"
                              : "bg-blue-100 text-blue-600";

                          return (
                            <ActivityItem
                              key={activity.id || `${activity.type}-${activity.timestamp}`}
                              icon={icon}
                              color={color}
                              title={activity.message || activity.type || "User activity"}
                              time={getRelativeTime(activity.timestamp || activity.createdAt)}
                            />
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Column */}
                <div className="space-y-6">
                  <div className="border border-slate-200 rounded-2xl p-6 bg-white flex flex-col">
                    <div className="flex justify-between items-start mb-6">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                          <Smartphone className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="font-bold text-slate-900">
                            Assigned Devices
                          </h4>
                          <p className="text-xs text-slate-500">
                            {selectedUserDevices.length} devices assigned
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => openManageDevices(selectedUser)}
                        className="px-4 py-1.5 border border-blue-200 text-blue-600 rounded-lg text-xs font-bold hover:bg-blue-50 transition-colors"
                      >
                        Manage
                      </button>
                    </div>

                    <div className="space-y-3 flex-1 overflow-y-auto max-h-[400px] pr-2 custom-scrollbar">
                      {selectedUserDevices.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-200 px-4 py-4 text-xs text-slate-500">
                          No devices are assigned to this user.
                        </div>
                      ) : (
                        selectedUserDevices.map((device) => (
                          <DeviceRow
                            key={device.id}
                            name={device.name}
                            type={device.type}
                            status={device.status}
                          />
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer - Fixed at bottom */}
            <div className="shrink-0 border-t border-slate-100 pt-6 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-500">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-sm text-slate-900">
                    User ID: {selectedUser.id}
                  </div>
                  <div className="text-xs text-slate-500">
                    View complete user profile
                  </div>
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={closeModal}
                  className="px-6 py-2.5 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  onClick={() => openEditUser(selectedUser)}
                  className="px-6 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 shadow-lg shadow-blue-200 flex items-center gap-2"
                >
                  <Laptop className="w-4 h-4" /> Manage Account
                </button>
              </div>
            </div>
          </div>
        </ModalLayout>
      )}

      {/* 3. Manage Devices Modal */}
      {activeModal === "manage_devices" && selectedUser && (
        <ModalLayout
          title="Manage Devices"
          subtitle={`Assign devices to ${selectedUser.name}`}
          icon="smartphone"
          onClose={closeModal}
          width="max-w-4xl"
        >
          <div className="space-y-6">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search by device name, type, or ID..."
                value={deviceSearchQuery}
                onChange={(event) => setDeviceSearchQuery(event.target.value)}
                className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none shadow-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-4 mb-4">
              <SummaryPill
                label="Total Devices"
                value={String(devices.length)}
                icon={Smartphone}
                color="text-blue-600 bg-blue-50"
              />
              <SummaryPill
                label="Selected"
                value={String(selectedUserDevices.length)}
                icon={CheckCircle}
                color="text-emerald-600 bg-emerald-50"
              />
              <SummaryPill
                label="Unassigned"
                value={String(unassignedDevicesCount)}
                icon={Radio}
                color="text-purple-600 bg-purple-50"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[400px] overflow-y-auto p-1">
              {manageDevicesList.length === 0 ? (
                <div className="col-span-full rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                  No matching devices.
                </div>
              ) : (
                manageDevicesList.map((device) => {
                  const assignedUserId = getAssignedUserId(device);
                  const assignedToSelected = assignedUserId === selectedUser.id;
                  const assignedToOther = Boolean(assignedUserId) && !assignedToSelected;

                  return (
                    <div
                      key={device.id}
                      className={`p-4 rounded-xl border-2 transition-all flex items-start gap-4 ${assignedToSelected ? "border-blue-500 bg-blue-50/30" : assignedToOther ? "border-amber-200 bg-amber-50/40" : "border-slate-100 hover:border-blue-200 bg-white"}`}
                    >
                      <div className="flex-1">
                        <div className="flex justify-between items-start mb-1 gap-2">
                          <h4 className="font-bold text-slate-900 text-sm">
                            {device.name}
                          </h4>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${device.status === "Online" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
                          >
                            {device.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                          <span>{device.type}</span>
                          <span>•</span>
                          <span>{device.id}</span>
                        </div>

                        <div className="text-xs mb-3 text-slate-600">
                          {assignedToSelected
                            ? "Assigned to this user"
                            : assignedToOther
                              ? `Assigned to ${device.assignedTo?.name || device.assignedTo?.id || "another user"}`
                              : "Unassigned"}
                        </div>

                        <button
                          type="button"
                          disabled={deviceAssigningId === device.id}
                          onClick={() => toggleDeviceAssignment(selectedUser, device)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold border ${assignedToSelected ? "border-red-200 text-red-700 hover:bg-red-50" : "border-blue-200 text-blue-700 hover:bg-blue-50"} disabled:opacity-60`}
                        >
                          {assignedToSelected ? (
                            <>
                              <X className="w-3.5 h-3.5" /> Unassign
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5" /> Assign
                            </>
                          )}
                        </button>
                      </div>

                      <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm">
                        <Smartphone className="w-5 h-5" />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </ModalLayout>
      )}

      {/* 4. Edit User Modal */}
      {activeModal === "edit" && selectedUser && (
        <ModalLayout
          title="Edit User"
          subtitle="Update user information and permissions"
          icon="edit"
          onClose={closeModal}
          footer={
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center text-blue-600">
                  <Check className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-sm text-slate-900">Update user account</div>
                  <div className="text-xs text-slate-500">Changes will be saved to Firebase</div>
                </div>
              </div>
              <div className="flex gap-3">
                <button onClick={closeModal} className="px-6 py-2.5 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50">
                  Cancel
                </button>
                <button
                  onClick={handleSaveUser}
                  disabled={savingUser}
                  className="px-6 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 shadow-lg shadow-blue-200 flex items-center gap-2 disabled:opacity-60"
                >
                  <Check className="w-4 h-4" /> {savingUser ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </div>
          }
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-6">
              <Section title="Basic Information" subtitle="User account details" icon={User} iconColor="text-blue-600 bg-blue-50">
                <Input
                  label="Full Name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
                <Input label="Email Address" value={selectedUser.email} disabled />
              </Section>
            </div>

            <div className="space-y-6">
              <Section title="Role & Permissions" subtitle="Access level and status" icon={Shield} iconColor="text-purple-600 bg-purple-50">
                <label className="block text-sm font-semibold text-slate-700 mb-2">User Role</label>
                <div className="relative mb-6">
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value)}
                    className="w-full border border-slate-200 rounded-lg py-3 px-4 appearance-none bg-white text-slate-900 font-medium text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="Admin">Admin</option>
                    <option value="User">User</option>
                    <option value="Technician">Technician</option>
                    <option value="Viewer">Viewer</option>
                  </select>
                  <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                </div>

                <div className="p-4 border border-purple-100 bg-purple-50 rounded-xl mb-6 overflow-hidden">
                  <div className="flex items-center gap-2 mb-2">
                    <Shield className="w-4 h-4 text-purple-600 shrink-0" />
                    <span className="font-bold text-sm text-purple-900 break-words">
                      {editRole === "Admin"
                        ? "Administrator Access"
                        : editRole === "User"
                        ? "User Support Access"
                        : editRole === "Technician"
                        ? "Technician Access"
                        : "Viewer Access"}
                    </span>
                  </div>
                  <p className="text-xs text-purple-700 leading-relaxed break-words">
                    {editRole === "Admin"
                      ? "Full access to all system features, users, and devices."
                      : editRole === "User"
                      ? "Can sign in to the user portal and create/track support tickets."
                      : editRole === "Technician"
                      ? "Limited access to assigned devices and basic features."
                      : "Read-only access to system data and reports."}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <div className="flex justify-between items-center mb-2">
                    <div className="font-bold text-sm text-slate-900">Account Status</div>
                    <ToggleSwitch
                      checked={editStatus === "Active"}
                      onChange={(val) => setEditStatus(val ? "Active" : "Disabled")}
                    />
                  </div>
                  <div className="text-xs text-slate-500 mb-3">Enable or disable user access</div>
                  <div className={`inline-flex items-center gap-2 px-3 py-1.5 border rounded-lg text-xs font-bold ${editStatus === "Active" ? "bg-emerald-50 border-emerald-100 text-emerald-700" : "bg-slate-100 border-slate-200 text-slate-600"}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${editStatus === "Active" ? "bg-emerald-500" : "bg-slate-400"}`}></span>
                    Account is {editStatus === "Active" ? "active" : "disabled"}
                  </div>
                </div>
              </Section>
            </div>
          </div>
          {saveError && (
            <div className="mt-4 p-3 rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm">{saveError}</div>
          )}
        </ModalLayout>
      )}
    </div>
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
                onSelect && onSelect(option);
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

function ActionMenu({
  // eslint-disable-next-line no-unused-vars
  user,
  canCreateUsers = false,
  canDeleteUsers = false,
  isOpen,
  onToggle,
  onAction,
}) {
  return (
    <div className={`relative ${isOpen ? "z-[60]" : "z-10"}`}>
      <button
        onClick={onToggle}
        className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-400 hover:text-slate-600"
      >
        <MoreVertical className="w-5 h-5" />
      </button>
      {isOpen && (
        <div className="absolute top-full right-0 mt-2 bg-white border border-slate-100 rounded-xl shadow-xl z-[70] min-w-max overflow-hidden">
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
            <Edit className="w-4 h-4" /> Edit User
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAction("reset");
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3 border-b border-slate-100"
          >
            <Key className="w-4 h-4" /> Reset Password
          </button>
          {canCreateUsers && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onAction("add_user");
              }}
              className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3 border-b border-slate-100"
            >
              <Plus className="w-4 h-4" /> Add User
            </button>
          )}
          <div className="border-b border-slate-100"></div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAction("disable");
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-slate-50 flex items-center gap-3"
          >
            <Ban className="w-4 h-4" /> Disable User
          </button>
          {canDeleteUsers && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onAction("delete");
              }}
              className="w-full text-left px-4 py-2.5 text-sm text-red-700 hover:bg-red-50 flex items-center gap-3 border-t border-slate-100"
            >
              <Trash2 className="w-4 h-4" /> Delete User
            </button>
          )}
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
        AD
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
              alert("Profile Settings");
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3 border-b border-slate-100"
          >
            <User className="w-4 h-4" /> Profile Settings
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              alert("Account Preferences");
            }}
            className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3 border-b border-slate-100"
          >
            <Shield className="w-4 h-4" /> Account Preferences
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

function RoleBadge({ role }) {
  const normalizedRole = String(role || "User");
  const styles = {
    Admin: "bg-purple-100 text-purple-700 border-purple-200",
    Technician: "bg-slate-100 text-slate-600 border-slate-200",
    User: "bg-blue-100 text-blue-700 border-blue-200",
  };

  const badgeStyle =
    styles[normalizedRole] || "bg-blue-100 text-blue-700 border-blue-200";

  return (
    <span
      className={`inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition-colors shadow-sm border ${badgeStyle}`}
    >
      {normalizedRole}
    </span>
  );
}

function StatusBadge({ status, isOnline, pendingVerification = false }) {
  if (pendingVerification) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-600">
        <span className="w-2 h-2 rounded-full bg-amber-500"></span>
        Pending Verification
      </span>
    );
  }

  const normalized = String(status || "").toLowerCase();
  const isAccountActive = normalized === "active";
  const isActuallyOnline = isOnline === true;
  const isPending = normalized === "pending verification";

  const label = isAccountActive
    ? isActuallyOnline
      ? "Online (متصل)"
      : "Offline (غير متصل)"
    : isPending
      ? "Pending Verification"
      : "Disabled (معطل)";

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-sm font-bold ${
        isAccountActive
          ? isActuallyOnline
            ? "text-emerald-600"
            : "text-slate-500"
          : isPending
            ? "text-amber-600"
            : "text-red-600"
      }`}
    >
      <span
        className={`w-2 h-2 rounded-full ${
          isAccountActive
            ? isActuallyOnline
              ? "bg-emerald-500"
              : "bg-slate-400"
            : isPending
              ? "bg-amber-500"
              : "bg-red-500"
        }`}
      ></span>
      {label}
    </span>
  );
}

function ModalLayout({
  title,
  subtitle,
  iconImage,
  iconLetter,
  iconEmoji,
  iconColor,
  icon,
  onClose,
  children,
  footer,
  width = "max-w-5xl",
}) {
  const [iconImageFailedSrc, setIconImageFailedSrc] = useState("");

  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div
        className={`bg-white w-full ${width} rounded-3xl shadow-2xl flex flex-col max-h-[95vh]`}
      >
        {/* Header — fixed top */}
        <div className="px-8 py-6 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-4">
            {iconImage && iconImageFailedSrc !== iconImage ? (
              <div className="relative">
                <img
                  src={iconImage}
                  alt={`${title} avatar`}
                  className="w-14 h-14 rounded-2xl object-cover border border-slate-200 shadow-lg shadow-blue-100"
                  onError={() => setIconImageFailedSrc(iconImage)}
                />
                {iconEmoji && (
                  <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full border border-white bg-white/95 shadow-[0_2px_10px_rgba(15,23,42,0.18)] text-xs leading-none flex items-center justify-center">
                    {iconEmoji}
                  </span>
                )}
              </div>
            ) : iconLetter ? (
              <div className="relative">
                <div
                  className={`w-14 h-14 rounded-2xl ${iconColor} flex items-center justify-center text-white font-bold text-xl shadow-lg shadow-blue-100`}
                >
                  {iconLetter}
                </div>
                {iconEmoji && (
                  <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full border border-white bg-white/95 shadow-[0_2px_10px_rgba(15,23,42,0.18)] text-xs leading-none flex items-center justify-center">
                    {iconEmoji}
                  </span>
                )}
              </div>
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-100">
                {icon === "smartphone" ? (
                  <Smartphone className="w-7 h-7" />
                ) : icon === "edit" ? (
                  <MoreHorizontal className="w-7 h-7" />
                ) : (
                  <Plus className="w-7 h-7" />
                )}
              </div>
            )}
            <div>
              <h3 className="text-2xl font-bold text-slate-900">{title}</h3>
              <div className="flex items-center gap-2 text-sm text-slate-500 mt-1">
                {subtitle.includes("@") && <Mail className="w-3.5 h-3.5" />}
                {subtitle}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-slate-100 rounded-full transition-colors border border-transparent hover:border-slate-200 shrink-0"
          >
            <X className="w-6 h-6 text-slate-400" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-8 overflow-y-auto flex-1 bg-white">{children}</div>

        {/* Footer — fixed bottom, outside scroll */}
        {footer && (
          <div className="px-8 py-5 border-t border-slate-100 shrink-0 bg-white rounded-b-3xl">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, subtitle, icon: _Icon, iconColor, children }) {
  return (
    <div className="border border-slate-200 rounded-2xl p-6 overflow-hidden">
      <div className="flex items-center gap-3 mb-6 min-w-0">
        <div
          className={`w-10 h-10 rounded-xl shrink-0 ${iconColor} flex items-center justify-center`}
        >
          {React.createElement(_Icon, { className: "w-5 h-5" })}
        </div>
        <div className="min-w-0">
          <h4 className="font-bold text-slate-900 truncate">{title}</h4>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function Input({ label, value, placeholder, onChange, type = "text", readOnly = false, disabled = false, helperText = "" }) {
  return (
    <div>
      <label className="block text-sm font-semibold text-slate-700 mb-2">
        {label}
      </label>
      <input
        type={type}
        value={onChange ? value || "" : undefined}
        defaultValue={onChange ? undefined : value}
        onChange={onChange}
        placeholder={placeholder}
        readOnly={readOnly}
        disabled={disabled}
        className={`w-full border border-slate-200 rounded-lg py-3 px-4 focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm ${readOnly || disabled ? "bg-slate-50 text-slate-600 cursor-not-allowed" : "text-slate-900 bg-white"}`}
      />
      {helperText && <p className="mt-1 text-xs text-slate-500">{helperText}</p>}
    </div>
  );
}

function ToggleSwitch({ checked, onChange }) {
  return (
    <label className="relative inline-flex items-center cursor-pointer">
      <input
        type="checkbox"
        className="sr-only peer"
        checked={Boolean(checked)}
        onChange={(e) => onChange && onChange(e.target.checked)}
      />
      <div className="w-14 h-7 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-blue-600"></div>
    </label>
  );
}

function ActivityItem({ icon: _Icon, color, title, time }) {
  return (
    <div className="relative z-10 flex items-center gap-4">
      <div
        className={`w-10 h-10 rounded-full ${color} flex items-center justify-center shrink-0`}
      >
        {React.createElement(_Icon, { className: "w-4 h-4" })}
      </div>
      <div>
        <div className="font-bold text-sm text-slate-900">{title}</div>
        <div className="text-xs text-slate-500">{time}</div>
      </div>
    </div>
  );
}

function DeviceRow({ name, type, status }) {
  return (
    <div className="flex items-center justify-between p-4 border border-slate-100 rounded-xl hover:bg-slate-50 transition-colors">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-sm shadow-blue-200">
          <Smartphone className="w-5 h-5" />
        </div>
        <div>
          <div className="font-bold text-sm text-slate-900">{name}</div>
          <div className="text-xs text-slate-500">{type}</div>
        </div>
      </div>
      <span
        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${status === "Online" ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-slate-50 text-slate-600 border-slate-100"}`}
      >
        {status}
      </span>
    </div>
  );
}

function SummaryPill({ label, value, icon: _Icon, color }) {
  return (
    <div className="flex flex-col items-center justify-center p-3 rounded-xl border border-slate-100 bg-white shadow-sm">
      {React.createElement(_Icon, { className: `w-5 h-5 mb-1 ${color.split(" ")[0]}` })}
      <div className="text-xs text-slate-500 font-medium">{label}</div>
      <div className="text-xl font-bold text-slate-900">{value}</div>
    </div>
  );
}

function ToastMessage({ tone = "success", message, onClose }) {
  const isError = tone === "error";

  return (
    <div className="fixed bottom-6 right-6 z-[70] motion-toast-enter">
      <div
        className={`flex items-center gap-3 rounded-xl border px-4 py-3 shadow-xl backdrop-blur-sm ${
          isError
            ? "border-red-200 bg-red-50/95 text-red-700"
            : "border-emerald-200 bg-emerald-50/95 text-emerald-700"
        }`}
      >
        {isError ? (
          <AlertTriangle className="w-4 h-4" />
        ) : (
          <CheckCircle className="w-4 h-4" />
        )}
        <span className="text-sm font-medium">{message}</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 hover:bg-white/70"
          aria-label="Close notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

function ConfirmActionModal({
  title,
  message,
  confirmLabel = "Confirm",
  tone = "danger",
  onCancel,
  onConfirm,
}) {
  const isDanger = tone === "danger";

  return (
    <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-sm z-[65] flex items-center justify-center p-4 motion-fade-up">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl p-6 motion-scale-in">
        <h4 className="text-lg font-bold text-slate-900">{title}</h4>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">{message}</p>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 rounded-lg text-sm font-medium text-white ${
              isDanger ? "bg-red-600 hover:bg-red-700" : "bg-blue-600 hover:bg-blue-700"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default Users;
