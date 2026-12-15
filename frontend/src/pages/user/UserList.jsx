import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../../services/api";
import PageHeader from "../../components/common/PageHeader";
import { useAuth } from "../../hooks/useAuth";
import { toast } from "react-hot-toast";
import {
    Users,
    ShieldCheck,
    Wrench,
    Trophy,
    Plus,
    Search,
    Edit2,
    Trash2,
    Key,
    Clock,
    DollarSign,
    CheckCircle2,
    X,
    TrendingUp,
    UserCheck,
    Briefcase,
    Camera,
    ChevronRight,
    Power
} from "lucide-react";
import TableContainer from "../../components/common/TableContainer";
import CustomSelect from "../../components/common/CustomSelect";
import Pagination from "../../components/common/Pagination";
import TableEmptyState from "../../components/common/TableEmptyState";
import TableLoadingState from "../../components/common/TableLoadingState";
import UserAvatar from "../../components/common/UserAvatar";
import ProfilePhotoAdjustModal from "../../components/common/ProfilePhotoAdjustModal";
import TechnicianPerformanceModal from "../../components/TechnicianPerformanceModal";
import ConfirmModal from "../../components/ConfirmModal";
import { TECHNICIAN_SPECIALTIES, getSpecialtyMeta, normalizeSpecialties } from "../../utils/technicianSpecialties";

export default function UserList() {
    const { user: currentUser } = useAuth();
    const navigate = useNavigate();
    const [users, setUsers] = useState([]);
    const [performance, setPerformance] = useState([]);
    const [roles, setRoles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState("users"); // 'users' | 'performance'
    const [searchTerm, setSearchTerm] = useState("");
    const [roleFilter, setRoleFilter] = useState("");
    const [specialtyFilter, setSpecialtyFilter] = useState("");
    const [selectedTechnicianPerfId, setSelectedTechnicianPerfId] = useState(null);
    const [userToToggleStatus, setUserToToggleStatus] = useState(null);
    const [isTogglingStatus, setIsTogglingStatus] = useState(false);

    // Standardized Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [totalPages, setTotalPages] = useState(1);

    // Modal States
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState("create"); // 'create' | 'edit'
    const [selectedUser, setSelectedUser] = useState(null);
    const [userToDelete, setUserToDelete] = useState(null);
    const [isDeletingUser, setIsDeletingUser] = useState(false);
    const [superAdminTarget, setSuperAdminTarget] = useState(null);
    const [superAdminPassword, setSuperAdminPassword] = useState("");
    const [superAdminConfirm, setSuperAdminConfirm] = useState("");
    const [isUpdatingSuperAdmin, setIsUpdatingSuperAdmin] = useState(false);
    const [formData, setFormData] = useState({
        nama: "",
        username: "",
        email: "",
        password: "",
        currentPassword: "",
        role: "teknisi",
        roleIds: [],
        spesialisasi: []
    });
    const [submitting, setSubmitting] = useState(false);

    // Reset Password Modal
    const [isResetModalOpen, setIsResetModalOpen] = useState(false);
    const [newPassword, setNewPassword] = useState("");
    const [resetCurrentPassword, setResetCurrentPassword] = useState("");

    // Photo Adjuster Modal
    const [adjustPhotoSrc, setAdjustPhotoSrc] = useState(null);
    const [uploadingUserPhoto, setUploadingUserPhoto] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchData(searchTerm, currentPage);
        }, searchTerm ? 300 : 0);
        return () => clearTimeout(timer);
    }, [currentPage, pageSize, roleFilter, specialtyFilter, searchTerm]);

    async function fetchData(targetSearch = searchTerm, page = currentPage) {
        setLoading(true);
        try {
            const params = {
                page,
                limit: pageSize,
            };
            if (roleFilter) params.role = roleFilter;
            if (specialtyFilter) params.spesialisasi = specialtyFilter;
            if (targetSearch.trim()) params.search = targetSearch.trim();

            const perfParams = specialtyFilter ? { spesialisasi: specialtyFilter } : undefined;

            const [usersRes, perfRes, rolesRes] = await Promise.all([
                api.get("/users", { params }),
                api.get("/users/performance", { params: perfParams }),
                api.get("/roles")
            ]);
            setRoles(rolesRes.data || []);

            if (usersRes.data && usersRes.data.pagination) {
                setUsers(usersRes.data.data);
                setTotalItems(usersRes.data.pagination.total);
                setTotalPages(usersRes.data.pagination.totalPages);
            } else if (Array.isArray(usersRes.data)) {
                let filtered = usersRes.data;
                if (roleFilter) filtered = filtered.filter(u => u.user_roles?.some(item => item.role.slug === roleFilter));
                if (specialtyFilter) filtered = filtered.filter(u => normalizeSpecialties(u.spesialisasi).includes(specialtyFilter));
                if (targetSearch.trim()) {
                    const q = targetSearch.toLowerCase();
                    filtered = filtered.filter(u => u.nama.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
                }
                setTotalItems(filtered.length);
                setTotalPages(Math.ceil(filtered.length / pageSize) || 1);
                const start = (page - 1) * pageSize;
                setUsers(filtered.slice(start, start + pageSize));
            }

            setPerformance(perfRes.data);
        } catch (err) {
            console.error(err);
            toast.error("Gagal memuat data pengguna & performa");
        } finally {
            setLoading(false);
        }
    }

    // Handlers
    function handleOpenCreateModal() {
        setModalMode("create");
        setSelectedUser(null);
        setFormData({ nama: "", username: "", email: "", password: "", currentPassword: "", role: "teknisi", roleIds: [], spesialisasi: [] });
        setIsModalOpen(true);
    }

    function handleOpenEditModal(user) {
        setModalMode("edit");
        setSelectedUser(user);
        setFormData({
            nama: user.nama,
            username: user.username || "",
            email: user.email,
            password: "",
            currentPassword: "",
            role: user.role,
            roleIds: user.user_roles?.map(item => item.role.id) || [],
            spesialisasi: normalizeSpecialties(user.spesialisasi)
        });
        setIsModalOpen(true);
    }

    function handleOpenResetModal(user) {
        setSelectedUser(user);
        setNewPassword("");
        setResetCurrentPassword("");
        setIsResetModalOpen(true);
    }

    function closeResetModal() {
        setIsResetModalOpen(false);
        setNewPassword("");
        setResetCurrentPassword("");
    }

    async function handleSubmit(e) {
        e.preventDefault();
        if (!formData.nama || (!formData.username && !formData.email)) {
            toast.error("Nama dan Username wajib diisi");
            return;
        }

        setSubmitting(true);
        try {
            if (modalMode === "create") {
                if (!formData.password) {
                    toast.error("Password wajib diisi untuk user baru");
                    setSubmitting(false);
                    return;
                }
                const res = await api.post("/users", formData);
                toast.success(res.data.message || "User berhasil ditambahkan");
            } else {
                const res = await api.put(`/users/${selectedUser.id}`, formData);
                await api.put(`/users/${selectedUser.id}/roles`, { roleIds: formData.roleIds });
                toast.success(res.data.message || "User berhasil diperbarui");
            }
            setIsModalOpen(false);
            fetchData();
        } catch (err) {
            toast.error(err.response?.data?.message || "Terjadi kesalahan");
        } finally {
            setSubmitting(false);
        }
    }

    async function handleResetPasswordSubmit(e) {
        e.preventDefault();
        if (!newPassword || newPassword.length < 6) {
            toast.error("Password minimal 6 karakter");
            return;
        }

        setSubmitting(true);
        try {
            const res = await api.put(`/users/${selectedUser.id}`, { password: newPassword, currentPassword: resetCurrentPassword });
            toast.success("Password berhasil direset!");
            closeResetModal();
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal mereset password");
        } finally {
            setSubmitting(false);
        }
    }

    async function handleConfirmUserAdjustedPhoto(croppedFile) {
        if (!selectedUser) return;
        const fd = new FormData();
        fd.append("foto_profile", croppedFile);
        setUploadingUserPhoto(true);
        try {
            const res = await api.put(`/users/${selectedUser.id}/photo`, fd, {
                headers: { "Content-Type": "multipart/form-data" }
            });
            toast.success("Foto profil user berhasil diperbarui!");
            setSelectedUser(res.data.data);
            fetchData();
            setAdjustPhotoSrc(null);
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal mengunggah foto profil user");
        } finally {
            setUploadingUserPhoto(false);
        }
    }

    function handleDelete(id, nama) {
        setUserToDelete({ id, nama });
    }

    async function executeToggleUserStatus() {
        if (!userToToggleStatus) return;
        setIsTogglingStatus(true);
        try {
            const nextActive = userToToggleStatus.is_active === false;
            const res = await api.patch(`/users/${userToToggleStatus.id}/status`, { is_active: nextActive });
            toast.success(res.data?.message || (nextActive ? "Akun diaktifkan kembali" : "Akun dinonaktifkan"));
            setUserToToggleStatus(null);
            fetchData(searchTerm, currentPage);
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal mengubah status akun");
        } finally {
            setIsTogglingStatus(false);
        }
    }

    async function executeDeleteUser() {
        if (!userToDelete) return;
        setIsDeletingUser(true);
        try {
            const res = await api.delete(`/users/${userToDelete.id}`);
            toast.success(res.data.message || "User berhasil dihapus");
            setUserToDelete(null);
            fetchData();
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal menghapus user");
        } finally {
            setIsDeletingUser(false);
        }
    }

    async function handleSuperAdminChange(e) {
        e.preventDefault();
        if (!superAdminTarget || superAdminConfirm !== (superAdminTarget.username || String(superAdminTarget.id)) || !superAdminPassword) return;
        setIsUpdatingSuperAdmin(true);
        try {
            const enabled = !superAdminTarget.is_super_admin;
            await api.put(`/users/${superAdminTarget.id}/super-admin`, { enabled, currentPassword: superAdminPassword });
            toast.success(enabled ? "Super Admin baru telah ditetapkan" : "Akses Super Admin telah dicabut");
            setSuperAdminTarget(null);
            setSuperAdminPassword("");
            setSuperAdminConfirm("");
            setIsModalOpen(false);
            if (!enabled && superAdminTarget.id === currentUser?.id) {
                navigate("/", { replace: true });
            } else {
                fetchData();
            }
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal mengubah Super Admin");
        } finally {
            setIsUpdatingSuperAdmin(false);
        }
    }

    function closeSuperAdminDialog() {
        setSuperAdminTarget(null);
        setSuperAdminPassword("");
        setSuperAdminConfirm("");
    }

    // Derived Statistics
    const totalUsersCount = users.length;
    const userHasCapability = (user, code) => user.user_roles?.some(({ role }) =>
        roles.find(available => available.id === role.id)?.permissions?.some(permission => permission.code === code));
    const adminCount = users.filter(u => u.is_super_admin).length;
    const teknisiCount = users.filter(u => userHasCapability(u, "tickets.diagnosis")).length;
    const topPerformer = performance.length > 0 ? performance[0] : null;

    // Filtered Users
    const filteredUsers = users.filter(u => {
        if (roleFilter && !u.user_roles?.some(item => item.role.slug === roleFilter)) return false;
        if (searchTerm.trim()) {
            const term = searchTerm.toLowerCase();
            return u.nama.toLowerCase().includes(term) || u.email.toLowerCase().includes(term);
        }
        return true;
    });

    const formatCurrency = (val) => {
        return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(val || 0);
    };

    return (
        <div className="space-y-6">
            {/* Page Header */}
            <PageHeader
                icon={Users}
                title="Manajemen Staf & Performa"
                subtitle="Kelola akun staf, teknisi, dan pantau indikator kinerja (KPI)"
                actions={(
                    <button
                        type="button"
                        onClick={handleOpenCreateModal}
                        className="h-9 inline-flex items-center justify-center gap-1.5 px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors shadow-xs cursor-pointer whitespace-nowrap"
                    >
                        <Plus className="w-4 h-4 shrink-0" />
                        <span>Tambah User</span>
                    </button>
                )}
            />

            {/* Metrics Overview Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                        <Users className="w-6 h-6" />
                    </div>
                    <div>
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Staf</p>
                        <p className="text-2xl font-bold text-slate-900 mt-0.5">{totalUsersCount}</p>
                    </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                        <ShieldCheck className="w-6 h-6" />
                    </div>
                    <div>
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Super Admin</p>
                        <p className="text-2xl font-bold text-slate-900 mt-0.5">{adminCount}</p>
                    </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
                        <Wrench className="w-6 h-6" />
                    </div>
                    <div>
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Teknisi Aktif</p>
                        <p className="text-2xl font-bold text-slate-900 mt-0.5">{teknisiCount}</p>
                    </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600">
                        <Trophy className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Top Performer</p>
                        <p className="text-base font-bold text-slate-900 mt-0.5 truncate">
                            {topPerformer ? topPerformer.nama : "-"}
                        </p>
                        {topPerformer && (
                            <p className="text-2xs text-emerald-600 font-semibold">{topPerformer.completedCount} tiket selesai</p>
                        )}
                    </div>
                </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-slate-200 overflow-x-auto no-scrollbar">
                <button
                    onClick={() => setActiveTab("users")}
                    className={`flex items-center gap-2 px-4 sm:px-5 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        activeTab === "users"
                            ? "border-blue-600 text-blue-600"
                            : "border-transparent text-slate-500 hover:text-slate-700"
                    }`}
                >
                    <UserCheck className="w-4 h-4" />
                    <span>Daftar Akun User</span>
                </button>
                <button
                    onClick={() => setActiveTab("performance")}
                    className={`flex items-center gap-2 px-4 sm:px-5 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        activeTab === "performance"
                            ? "border-blue-600 text-blue-600"
                            : "border-transparent text-slate-500 hover:text-slate-700"
                    }`}
                >
                    <TrendingUp className="w-4 h-4" />
                    <span>Analitik Performa Teknisi</span>
                </button>
            </div>

            {/* TAB 1: USER LIST */}
            {activeTab === "users" && (
                <div className="space-y-4">
                    {/* Controls Bar */}
                    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
                        <div className="relative w-full sm:w-80">
                            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Cari nama atau email..."
                                value={searchTerm}
                                onChange={(e) => {
                                    setSearchTerm(e.target.value);
                                    setCurrentPage(1);
                                }}
                                className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                            />
                        </div>

                        <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto overflow-x-auto no-scrollbar py-0.5">
                            <button
                                onClick={() => { setRoleFilter(""); setCurrentPage(1); }}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                                    !roleFilter ? "bg-blue-600 text-white border-blue-600 shadow-xs" : "bg-white text-slate-600 border-slate-200"
                                }`}
                            >
                                Semua Role
                            </button>
                            {roles.map(role => <button key={role.id}
                                onClick={() => { setRoleFilter(role.slug); setCurrentPage(1); }}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                                    roleFilter === role.slug ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200"
                                }`}
                            >{role.name}</button>)}
                        </div>
                    </div>

                    {/* Specialization Filter Strip */}
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                        <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 mr-1 shrink-0">Spesialisasi Teknis:</span>
                        <button
                            type="button"
                            onClick={() => { setSpecialtyFilter(""); setCurrentPage(1); }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors shrink-0 cursor-pointer ${
                                !specialtyFilter ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                            }`}
                        >
                            Semua
                        </button>
                        {TECHNICIAN_SPECIALTIES.map((spec) => (
                            <button
                                key={spec.key}
                                type="button"
                                onClick={() => { setSpecialtyFilter(specialtyFilter === spec.key ? "" : spec.key); setCurrentPage(1); }}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors shrink-0 cursor-pointer ${
                                    specialtyFilter === spec.key ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                }`}
                            >
                                {spec.label}
                            </button>
                        ))}
                    </div>

                    <TableContainer
                        footer={
                            <Pagination
                                currentPage={currentPage}
                                totalPages={totalPages}
                                totalItems={totalItems}
                                pageSize={pageSize}
                                onPageChange={(p) => setCurrentPage(p)}
                                onPageSizeChange={(size) => {
                                    setPageSize(size);
                                    setCurrentPage(1);
                                }}
                                unitLabel="user"
                                disabled={loading}
                            />
                        }
                    >
                        {loading ? (
                            <TableLoadingState message="Memuat daftar pengguna & staf..." />
                        ) : users.length === 0 ? (
                            <TableEmptyState
                                icon={Users}
                                title="Pengguna Tidak Ditemukan"
                                description="Tidak ada data akun user yang cocok dengan kriteria filter atau pencarian Anda."
                                actionLabel={searchTerm || roleFilter || specialtyFilter ? "Reset Filter" : "Tambah User Baru"}
                                onAction={searchTerm || roleFilter || specialtyFilter ? () => { setSearchTerm(""); setRoleFilter(""); setSpecialtyFilter(""); setCurrentPage(1); } : handleOpenCreateModal}
                            />
                        ) : (
                            <>
                            {/* Mobile Card View (< sm) */}
                            <div className="lg:hidden divide-y divide-slate-100">
                                {users.map((u) => (
                                    <div
                                        key={u.id}
                                        onClick={(e) => {
                                            if (e.target.closest('button, a, input, select, textarea, label, [role="button"]')) return;
                                            handleOpenEditModal(u);
                                        }}
                                        className="p-3.5 active:bg-blue-50/60 transition-colors cursor-pointer"
                                    >
                                        <div className="flex items-start gap-3">
                                            <UserAvatar user={u} size="w-10 h-10" textSize="text-xs" rounded="rounded-full" />
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="font-semibold text-slate-900 truncate">{u.nama}</span>
                                                    <span className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-3xs font-bold border whitespace-nowrap ${
                                                        u.role === "admin"
                                                            ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                                            : u.role === "frontman"
                                                            ? "bg-amber-50 text-amber-700 border-amber-200"
                                                            : "bg-blue-50 text-blue-700 border-blue-200"
                                                    }`}>
                                                        {u.role === "admin" ? <ShieldCheck className="w-3 h-3" /> : u.role === "frontman" ? <UserCheck className="w-3 h-3" /> : <Wrench className="w-3 h-3" />}
                                                        <span className="capitalize">{u.user_roles?.map(item => item.role.name).join(", ") || u.role}</span>
                                                    </span>
                                                </div>
                                                <span className="font-mono text-3xs text-blue-600 block truncate">@{u.username || (u.email ? u.email.split("@")[0] : `user${u.id}`)}</span>
                                                <span className="font-mono text-3xs text-slate-500 block truncate">{u.email}</span>
                                                {normalizeSpecialties(u.spesialisasi).length > 0 && (
                                                    <div className="flex flex-wrap gap-1 mt-1.5">
                                                        {normalizeSpecialties(u.spesialisasi).map((spec) => {
                                                            const meta = getSpecialtyMeta(spec);
                                                            return (
                                                                <span key={spec} className={`px-1.5 py-0.5 rounded text-3xs font-semibold border ${meta.badgeClass}`}>
                                                                    {meta.label}
                                                                </span>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* Stats row */}
                                        <div className="mt-2 pt-2 border-t border-slate-100/80 text-3xs text-slate-600">
                                            {userHasCapability(u, "tickets.diagnosis") ? (
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-700 font-medium">
                                                        Assigned: {u.stats?.totalAssigned || 0}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setSelectedTechnicianPerfId(u.id);
                                                        }}
                                                        className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1"
                                                        title="Klik untuk melihat detail tiket yang diselesaikan teknisi ini"
                                                    >
                                                        <span>Selesai: {u.stats?.completedCount || 0}</span>
                                                        <ChevronRight className="w-3 h-3 text-emerald-600" />
                                                    </button>
                                                </div>
                                            ) : userHasCapability(u, "tickets.intake") ? (
                                                <span className="text-amber-700 font-medium">Service Advisor & Kasir</span>
                                            ) : (
                                                <span className="text-slate-400 italic">Administrator</span>
                                            )}
                                        </div>

                                        {/* Actions row */}
                                        <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-slate-100/80">
                                            <span className="text-3xs text-slate-400">
                                                Dibuat {new Date(u.created_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                                            </span>
                                            <div className="flex items-center gap-1">
                                                <Link
                                                    to="/attendance?tab=monitoring"
                                                    title={`Lihat Log Presensi ${u.nama}`}
                                                    className="p-2 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                                                >
                                                    <UserCheck className="w-4 h-4" />
                                                </Link>
                                                {(!u.is_super_admin || u.id === currentUser?.id) && <button
                                                    type="button"
                                                    onClick={() => handleOpenResetModal(u)}
                                                    title="Reset Password"
                                                    className="p-2 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                                                >
                                                    <Key className="w-4 h-4" />
                                                </button>}
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenEditModal(u)}
                                                    title="Edit User"
                                                    className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                >
                                                    <Edit2 className="w-4 h-4" />
                                                </button>
                                                {u.id !== currentUser?.id && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setUserToToggleStatus(u)}
                                                        title={u.is_active === false ? "Aktifkan Kembali Akun" : "Nonaktifkan Akun (Mantan Staf)"}
                                                        className={`p-2 rounded-lg transition-colors cursor-pointer ${
                                                            u.is_active === false
                                                                ? "text-emerald-600 hover:bg-emerald-50"
                                                                : "text-slate-500 hover:text-amber-600 hover:bg-amber-50"
                                                        }`}
                                                    >
                                                        <Power className="w-4 h-4" />
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => handleDelete(u.id, u.nama)}
                                                    title="Hapus User"
                                                    className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Desktop Table View (>= sm) */}
                            <table className="hidden lg:table w-full text-sm text-left whitespace-nowrap">
                                <thead className="table-header">
                                    <tr>
                                        <th className="px-6 py-3.5">User</th>
                                        <th className="px-6 py-3.5">Email</th>
                                        <th className="px-6 py-3.5">Role</th>
                                        <th className="px-6 py-3.5">Statistik Tiket</th>
                                        <th className="px-6 py-3.5">Tgl Dibuat</th>
                                        <th className="px-6 py-3.5 text-right w-28">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {users.map((u) => (
                                        <tr 
                                            key={u.id} 
                                            onClick={(e) => {
                                                if (e.target.closest('button, a, input, select, textarea, label, [role="button"]')) return;
                                                handleOpenEditModal(u);
                                            }}
                                            className={`hover:bg-blue-50/40 cursor-pointer transition-colors ${u.is_active === false ? "opacity-70 bg-slate-50/70" : ""}`}
                                        >
                                            <td className="px-6 py-4 font-medium text-slate-900">
                                                <div className="flex items-center gap-3">
                                                    <UserAvatar user={u} size="w-9 h-9" textSize="text-xs" rounded="rounded-full" />
                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <span className="font-semibold text-slate-900">{u.nama}</span>
                                                            {u.is_active === false && (
                                                                <span className="px-2 py-0.5 rounded-full text-2xs font-bold bg-slate-200 text-slate-600 border border-slate-300">
                                                                    Nonaktif
                                                                </span>
                                                            )}
                                                        </div>
                                                        <span className="font-mono text-3xs text-blue-600 block">@{u.username || (u.email ? u.email.split("@")[0] : `user${u.id}`)}</span>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-slate-600 font-mono text-xs">{u.email}</td>
                                            <td className="px-6 py-4">
                                                <div className="flex flex-col gap-1">
                                                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 w-fit max-w-max ${
                                                        u.role === "admin"
                                                            ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                                            : u.role === "frontman"
                                                            ? "bg-amber-50 text-amber-700 border-amber-200"
                                                            : "bg-blue-50 text-blue-700 border-blue-200"
                                                    }`}>
                                                        {u.role === "admin" ? <ShieldCheck className="w-3.5 h-3.5" /> : u.role === "frontman" ? <UserCheck className="w-3.5 h-3.5" /> : <Wrench className="w-3.5 h-3.5" />}
                                                        <span className="capitalize">{u.user_roles?.map(item => item.role.name).join(", ") || u.role}</span>
                                                    </span>
                                                    {normalizeSpecialties(u.spesialisasi).length > 0 && (
                                                        <div className="flex flex-wrap gap-1">
                                                            {normalizeSpecialties(u.spesialisasi).map((spec) => {
                                                                const meta = getSpecialtyMeta(spec);
                                                                return (
                                                                    <span key={spec} className={`px-2 py-0.5 rounded-md text-2xs font-semibold border ${meta.badgeClass}`}>
                                                                        {meta.label}
                                                                    </span>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-xs text-slate-600">
                                                {userHasCapability(u, "tickets.diagnosis") ? (
                                                    <div className="flex items-center gap-2">
                                                        <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-700 font-medium">
                                                            Assigned: {u.stats?.totalAssigned || 0}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setSelectedTechnicianPerfId(u.id);
                                                            }}
                                                            className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                                                            title="Klik untuk melihat detail tiket yang diselesaikan teknisi ini"
                                                        >
                                                            <span>Selesai: {u.stats?.completedCount || 0}</span>
                                                            <ChevronRight className="w-3 h-3 text-emerald-600" />
                                                        </button>
                                                    </div>
                                                ) : userHasCapability(u, "tickets.intake") ? (
                                                    <span className="text-amber-700 font-medium">Service Advisor & Kasir</span>
                                                ) : (
                                                    <span className="text-slate-400 italic">Administrator</span>
                                                )}
                                            </td>
                                            <td className="px-6 py-4 text-slate-500 text-xs">
                                                {new Date(u.created_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Link
                                                        to="/attendance?tab=monitoring"
                                                        title={`Lihat Log Presensi ${u.nama}`}
                                                        className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                                                    >
                                                        <UserCheck className="w-4 h-4" />
                                                    </Link>
                                                    {(!u.is_super_admin || u.id === currentUser?.id) && <button
                                                        type="button"
                                                        onClick={() => handleOpenResetModal(u)}
                                                        title="Reset Password"
                                                        className="p-2 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                                                    >
                                                        <Key className="w-4 h-4" />
                                                    </button>}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenEditModal(u)}
                                                        title="Edit User"
                                                        className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                    >
                                                        <Edit2 className="w-4 h-4" />
                                                    </button>
                                                    {u.id !== currentUser?.id && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setUserToToggleStatus(u)}
                                                            title={u.is_active === false ? "Aktifkan Kembali Akun" : "Nonaktifkan Akun (Mantan Staf)"}
                                                            className={`p-2 rounded-lg transition-colors cursor-pointer ${
                                                                u.is_active === false
                                                                    ? "text-emerald-600 hover:bg-emerald-50"
                                                                    : "text-slate-400 hover:text-amber-600 hover:bg-amber-50"
                                                            }`}
                                                        >
                                                            <Power className="w-4 h-4" />
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(u.id, u.nama)}
                                                        title="Hapus User"
                                                        className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            </>
                        )}
                    </TableContainer>
                </div>
            )}

            {/* TAB 2: TECHNICIAN PERFORMANCE ANALYTICS */}
            {activeTab === "performance" && (
                <div className="space-y-6">
                    {/* Section Header Hint */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
                        <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shadow-2xs shrink-0">
                                <TrendingUp className="w-5 h-5" />
                            </div>
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">Peringkat & Kinerja Teknisi</h3>
                                <p className="text-xs text-slate-500">Filter per spesialisasi agar perbandingan durasi servis & nilai pekerjaan lebih adil. Klik kartu untuk rincian tiket.</p>
                            </div>
                        </div>
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                            <button
                                type="button"
                                onClick={() => setSpecialtyFilter("")}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0 cursor-pointer ${
                                    !specialtyFilter ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                }`}
                            >
                                Semua Divisi
                            </button>
                            {TECHNICIAN_SPECIALTIES.map((spec) => (
                                <button
                                    key={spec.key}
                                    type="button"
                                    onClick={() => setSpecialtyFilter(specialtyFilter === spec.key ? "" : spec.key)}
                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0 cursor-pointer ${
                                        specialtyFilter === spec.key ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                    }`}
                                >
                                    {spec.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Performance Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {performance.map((item, idx) => (
                            <div 
                                key={item.id} 
                                onClick={() => setSelectedTechnicianPerfId(item.id)}
                                className="bg-white rounded-2xl border border-slate-200 hover:border-blue-300 p-6 shadow-sm flex flex-col justify-between relative overflow-hidden group hover:shadow-md transition-all cursor-pointer"
                            >
                                {idx === 0 && (
                                    <div className="absolute top-0 right-0 bg-amber-500 text-white text-3xs font-bold px-3 py-1 rounded-bl-xl uppercase tracking-wider flex items-center gap-1 shadow-sm">
                                        <Trophy className="w-3 h-3" /> #1 Top Performer
                                    </div>
                                )}

                                <div>
                                    <div className="flex items-center gap-3 mb-4">
                                        <UserAvatar user={item} size="w-12 h-12" textSize="text-base" rounded="rounded-2xl" />
                                        <div className="min-w-0">
                                            <h3 className="font-bold text-slate-900 text-base group-hover:text-blue-600 transition-colors truncate">
                                                {item.nama}
                                            </h3>
                                            <p className="text-xs text-slate-500 font-mono truncate">{item.email}</p>
                                            {normalizeSpecialties(item.spesialisasi).length > 0 && (
                                                <div className="flex flex-wrap gap-1 mt-1.5">
                                                    {normalizeSpecialties(item.spesialisasi).map((spec) => {
                                                        const meta = getSpecialtyMeta(spec);
                                                        return (
                                                            <span key={spec} className={`px-2 py-0.5 rounded-md text-2xs font-semibold border ${meta.badgeClass}`}>
                                                                {meta.label}
                                                            </span>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Metrics Grid */}
                                    <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-100 text-xs">
                                        <div className="bg-slate-50 p-2.5 rounded-xl">
                                            <span className="text-slate-400 block font-medium">Total Ditugaskan</span>
                                            <span className="text-sm font-bold text-slate-800">{item.totalAssigned} Tiket</span>
                                        </div>

                                        <div className="bg-emerald-50 p-2.5 rounded-xl">
                                            <span className="text-emerald-600 block font-medium">Tiket Selesai</span>
                                            <span className="text-sm font-bold text-emerald-700">{item.completedCount} Tiket</span>
                                        </div>

                                        <div className="bg-indigo-50 p-2.5 rounded-xl">
                                            <span className="text-indigo-600 block font-medium">Dalam Perbaikan</span>
                                            <span className="text-sm font-bold text-indigo-700">{item.inProgressCount} Tiket</span>
                                        </div>

                                        <div className="bg-amber-50 p-2.5 rounded-xl">
                                            <span className="text-amber-600 block font-medium">Nilai Pekerjaan</span>
                                            <span className="text-xs font-bold text-amber-800 truncate block">{formatCurrency(item.totalRevenue)}</span>
                                        </div>
                                    </div>

                                    {/* Completion Rate Progress Bar */}
                                    <div className="mt-4">
                                        <div className="flex justify-between items-center text-xs font-medium mb-1.5">
                                            <span className="text-slate-600">Tingkat Penyelesaian</span>
                                            <span className="font-bold text-blue-600">{item.completionRate}%</span>
                                        </div>
                                        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-blue-600 rounded-full transition-all duration-500"
                                                style={{ width: `${item.completionRate}%` }}
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Bottom Speed Metric & Action Hint */}
                                <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                                    <div className="flex items-center gap-1.5">
                                        <Clock className="w-4 h-4 text-slate-400" />
                                        <span>Rata-rata Waktu:</span>
                                        <span className="font-semibold text-slate-800">
                                            {item.avgRepairHours > 0 ? `${item.avgRepairHours} jam` : "N/A"}
                                        </span>
                                    </div>
                                    <span className="text-blue-600 font-semibold group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-1 text-2xs">
                                        <span>Detail Tiket</span>
                                        <ChevronRight className="w-3.5 h-3.5" />
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* CREATE / EDIT USER MODAL */}
            {isModalOpen && (
                <div className="modal-shell z-[100] bg-slate-900/40 backdrop-blur-sm">
                    <div className="modal-panel max-w-lg max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden border-slate-200">
                        <div className="modal-grabber" />
                        <div className="modal-header shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-100">
                            <h3 className="text-lg font-bold text-slate-900">
                                {modalMode === "create" ? "Tambah Staf / User Baru" : "Edit Data User"}
                            </h3>
                            <button type="button" onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                        <div className="modal-body overflow-y-auto flex-1 custom-scrollbar space-y-4 px-5 py-4">
                            {modalMode === "edit" && selectedUser && (
                                <div className="flex items-center gap-3.5 p-3 bg-slate-50 border border-slate-200/80 rounded-xl">
                                    <UserAvatar user={selectedUser} size="w-12 h-12" textSize="text-sm" rounded="rounded-full" />
                                    <div className="flex-1 min-w-0">
                                        <p className="text-xs font-bold text-slate-900 truncate">{selectedUser.nama}</p>
                                        <p className="text-2xs text-slate-500 font-mono truncate">{selectedUser.email}</p>
                                        <label className="text-2xs text-blue-600 hover:text-blue-700 font-semibold cursor-pointer inline-flex items-center gap-1 mt-1">
                                            <Camera className="w-3 h-3" />
                                            <span>Ganti Foto Profil</span>
                                            <input
                                                type="file"
                                                accept="image/jpeg,image/png,image/webp"
                                                className="hidden"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    if (!file) return;
                                                    if (file.size > 10 * 1024 * 1024) {
                                                        return toast.error("Ukuran foto maksimal 10 MB");
                                                    }
                                                    const reader = new FileReader();
                                                    reader.onload = () => {
                                                        setAdjustPhotoSrc(reader.result);
                                                    };
                                                    reader.readAsDataURL(file);
                                                    e.target.value = "";
                                                }}
                                            />
                                        </label>
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                                <input
                                    type="text"
                                    required
                                    placeholder="Contoh: Budi Santoso"
                                    value={formData.nama}
                                    onChange={(e) => setFormData({ ...formData, nama: e.target.value })}
                                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Username <span className="text-blue-600 font-bold">(Kredensial Login Utama)</span>
                                </label>
                                <input
                                    type="text"
                                    required
                                    placeholder="Contoh: budi, teknisi1"
                                    value={formData.username}
                                    onChange={(e) => setFormData({ ...formData, username: e.target.value.toLowerCase().replace(/\s+/g, "") })}
                                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                                <input
                                    type="email"
                                    required
                                    placeholder="nama@workshop.com"
                                    value={formData.email}
                                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    {modalMode === "create" ? "Password" : "Password Baru (Kosongkan jika tidak diubah)"}
                                </label>
                                <input
                                    type="password"
                                    placeholder="••••••••"
                                    value={formData.password}
                                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                    disabled={modalMode === "edit" && selectedUser?.is_super_admin && selectedUser.id !== currentUser?.id}
                                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                />
                                {modalMode === "edit" && selectedUser?.is_super_admin && selectedUser.id !== currentUser?.id && <p className="text-2xs text-slate-500 mt-1">Super Admin lain mengubah kata sandinya sendiri melalui Profil.</p>}
                            </div>

                            {modalMode === "edit" && formData.password && (
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">Konfirmasi kata sandi Super Admin Anda</label>
                                    <input type="password" required value={formData.currentPassword} onChange={e => setFormData({ ...formData, currentPassword: e.target.value })} autoComplete="current-password" className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm" />
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Role / Peran</label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-slate-200 p-3">
                                    {roles.map(role => <label key={role.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                                        <input type="checkbox" checked={formData.roleIds.includes(role.id)} onChange={() => {
                                            const roleIds = formData.roleIds.includes(role.id) ? formData.roleIds.filter(id => id !== role.id) : [...formData.roleIds, role.id];
                                            setFormData({ ...formData, roleIds, role: roles.find(item => item.id === roleIds[0])?.slug || "teknisi" });
                                        }} />
                                        {role.name}
                                    </label>)}
                                </div>
                                <p className="text-2xs text-slate-400 mt-1">Bisa pilih lebih dari satu peran (mis. Teknisi + Kepala Teknisi).</p>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Spesialisasi Teknis <span className="font-normal text-slate-400">(Opsional)</span></label>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl border border-slate-200 p-3 bg-slate-50/50">
                                    {TECHNICIAN_SPECIALTIES.map((spec) => {
                                        const checked = (formData.spesialisasi || []).includes(spec.key);
                                        return (
                                            <label
                                                key={spec.key}
                                                className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                                                    checked ? "bg-blue-50 border-blue-200 text-blue-800" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => {
                                                        const current = formData.spesialisasi || [];
                                                        const next = current.includes(spec.key)
                                                            ? current.filter((item) => item !== spec.key)
                                                            : [...current, spec.key];
                                                        setFormData({ ...formData, spesialisasi: next });
                                                    }}
                                                    className="accent-blue-600"
                                                />
                                                <span>{spec.label}</span>
                                            </label>
                                        );
                                    })}
                                </div>
                                <p className="text-2xs text-slate-400 mt-1">Dipakai untuk rekomendasi penugasan tiket & filter KPI per keahlian. Kosongkan untuk staf non-teknis.</p>
                            </div>

                            {modalMode === "edit" && selectedUser && (
                                <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 flex items-center justify-between gap-3">
                                    <div>
                                        <p className="text-xs font-bold text-indigo-900">Akses Super Admin: {selectedUser.is_super_admin ? "Aktif" : "Tidak aktif"}</p>
                                        <p className="text-2xs text-indigo-700 mt-0.5">Terpisah dari peran biasa. Simpan perubahan akun sebelum mengubah akses ini.</p>
                                    </div>
                                    <button type="button" onClick={() => { setIsModalOpen(false); setSuperAdminTarget(selectedUser); }} className="shrink-0 px-3 py-2 rounded-lg bg-white border border-indigo-200 text-indigo-700 text-xs font-semibold">
                                        {selectedUser.is_super_admin ? "Cabut akses" : "Tetapkan"}
                                    </button>
                                </div>
                            )}
                        </div>

                            <div className="modal-footer shrink-0 flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-100 bg-slate-50/60">
                                <button
                                    type="button"
                                    onClick={() => setIsModalOpen(false)}
                                    className="btn-secondary h-8.5 px-3.5 text-xs"
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="btn-primary h-8.5 px-4 text-xs"
                                >
                                    {submitting ? "Menyimpan..." : "Simpan Perubahan"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {superAdminTarget && (
                <div className="modal-shell z-[100] bg-slate-900/50 backdrop-blur-sm">
                    <div className="modal-panel max-w-md max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden">
                        <div className="modal-header shrink-0 flex items-center justify-between gap-3 p-4 border-b border-slate-200">
                            <div>
                                <h3 className="text-base font-bold text-slate-900">{superAdminTarget.is_super_admin ? "Cabut Super Admin" : "Tetapkan Super Admin"}</h3>
                                <p className="text-xs text-slate-500">{superAdminTarget.nama} (@{superAdminTarget.username || superAdminTarget.id})</p>
                            </div>
                            <button type="button" disabled={isUpdatingSuperAdmin} onClick={closeSuperAdminDialog} aria-label="Tutup" className="text-slate-500"><X className="w-5 h-5" /></button>
                        </div>
                        <form onSubmit={handleSuperAdminChange} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                            <div className="modal-body overflow-y-auto flex-1 custom-scrollbar p-4 space-y-4">
                                <p className="text-xs text-slate-600 leading-relaxed">
                                    {superAdminTarget.is_super_admin
                                        ? "Akses akan dicabut segera. Super Admin terakhir tidak dapat dicabut."
                                        : "Akun ini akan langsung dapat mengelola pengguna, peran, dan seluruh modul. Pastikan pemilik akun berhasil login sebelum mencabut akses Super Admin lama."}
                                </p>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">Ketik username target untuk konfirmasi</label>
                                    <input value={superAdminConfirm} onChange={e => setSuperAdminConfirm(e.target.value)} placeholder={superAdminTarget.username || String(superAdminTarget.id)} autoComplete="off" className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" required />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">Kata sandi Super Admin Anda</label>
                                    <input type="password" value={superAdminPassword} onChange={e => setSuperAdminPassword(e.target.value)} autoComplete="current-password" className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" required />
                                </div>
                            </div>
                            <div className="modal-footer shrink-0 p-4 border-t border-slate-200 flex justify-end gap-2">
                                <button type="button" onClick={closeSuperAdminDialog} disabled={isUpdatingSuperAdmin} className="btn-secondary h-9 px-3 text-xs">Batal</button>
                                <button type="submit" disabled={isUpdatingSuperAdmin || superAdminConfirm !== (superAdminTarget.username || String(superAdminTarget.id)) || !superAdminPassword} className="btn-primary h-9 px-3 text-xs disabled:opacity-50">{isUpdatingSuperAdmin ? "Menyimpan..." : superAdminTarget.is_super_admin ? "Cabut akses" : "Tetapkan Super Admin"}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* RESET PASSWORD MODAL */}
            {isResetModalOpen && (
                <div className="modal-shell bg-slate-900/40 backdrop-blur-sm">
                    <div className="modal-panel max-w-sm border-slate-200">
                        <div className="modal-grabber" />
                        <div className="modal-body-tight">
                        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                            <h3 className="text-base font-bold text-slate-900">Reset Password User</h3>
                            <button onClick={closeResetModal} className="text-slate-400 hover:text-slate-600">
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleResetPasswordSubmit} className="space-y-4 pt-4">
                            <p className="text-xs text-slate-500">
                                Masukkan password baru untuk user <span className="font-semibold text-slate-800">{selectedUser?.nama}</span>.
                            </p>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Password Baru</label>
                                <input
                                    type="password"
                                    required
                                    minLength={6}
                                    placeholder="Minimal 6 karakter"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">Kata sandi Super Admin Anda</label>
                                <input type="password" required value={resetCurrentPassword} onChange={e => setResetCurrentPassword(e.target.value)} autoComplete="current-password" className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm" />
                            </div>

                            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={closeResetModal}
                                    className="px-4 py-2.5 text-xs font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50"
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="px-4 py-2.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-sm disabled:opacity-50"
                                >
                                    {submitting ? "Mereset..." : "Reset Password"}
                                </button>
                            </div>
                        </form>
                        </div>
                    </div>
                </div>
            )}
            {/* TECHNICIAN PERFORMANCE DETAIL MODAL */}
            <TechnicianPerformanceModal
                isOpen={Boolean(selectedTechnicianPerfId)}
                onClose={() => setSelectedTechnicianPerfId(null)}
                technicianId={selectedTechnicianPerfId}
            />

            {/* PROFILE PHOTO ADJUSTER MODAL */}
            {adjustPhotoSrc && (
                <ProfilePhotoAdjustModal
                    imageSrc={adjustPhotoSrc}
                    onClose={() => setAdjustPhotoSrc(null)}
                    onConfirm={handleConfirmUserAdjustedPhoto}
                    isSubmitting={uploadingUserPhoto}
                />
            )}

            {/* MODAL KONFIRMASI AKTIFKAN / NONAKTIFKAN USER */}
            <ConfirmModal
                isOpen={!!userToToggleStatus}
                title={userToToggleStatus?.is_active === false ? "Aktifkan Kembali Akun" : "Nonaktifkan Akun Staf"}
                message={
                    userToToggleStatus?.is_active === false
                        ? `Aktifkan kembali akun "${userToToggleStatus?.nama}" agar dapat login dan muncul di daftar staf aktif?`
                        : `Nonaktifkan akun "${userToToggleStatus?.nama}"? Pengguna tidak bisa login dan tidak muncul di pilihan teknisi aktif, namun seluruh riwayat tiket, KPI, dan audit log tetap tersimpan aman.`
                }
                confirmText={userToToggleStatus?.is_active === false ? "Aktifkan Akun" : "Nonaktifkan"}
                cancelText="Batal"
                isDanger={userToToggleStatus?.is_active !== false}
                loading={isTogglingStatus}
                onConfirm={executeToggleUserStatus}
                onCancel={() => setUserToToggleStatus(null)}
            />

            {/* MODAL KONFIRMASI HAPUS USER */}
            <ConfirmModal
                isOpen={!!userToDelete}
                title="Hapus Pengguna"
                message={`Apakah Anda yakin ingin menghapus akun pengguna "${userToDelete?.nama}"? Akses login dan data riwayat pengguna ini akan dinonaktifkan.`}
                confirmText="Hapus Pengguna"
                cancelText="Batal"
                isDanger={true}
                loading={isDeletingUser}
                onConfirm={executeDeleteUser}
                onCancel={() => setUserToDelete(null)}
            />
        </div>
    );
}
