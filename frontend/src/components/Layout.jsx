import React, { useState, useEffect, useCallback, useMemo, memo, Suspense, lazy } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import useRealtimeEvent from "../hooks/useRealtime";
import { useDevice } from "../hooks/useDevice";
import {
    LayoutDashboard,
    Users,
    UserCheck,
    UserPlus,
    MonitorSmartphone,
    Ticket,
    Wrench,
    FileText,
    LogOut,
    Menu,
    X,
    Settings,
    User as UserIcon,
    BookOpen,
    Plus,
    HeartHandshake,
    Laptop,
    RotateCcw,
    Database,
    Building2,
    ChevronDown,
    ChevronRight,
    QrCode,
    ShieldAlert,
    KeyRound,
    Clock,
    HelpCircle,
    Layers,
    Bluetooth,
    MessageCircle,
    Megaphone
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../services/api";
import ConnectivityBanner from "./ConnectivityBanner";
import NotificationBell from "./NotificationBell";
import UserAvatar from "./common/UserAvatar";
import ReloginModal from "./ReloginModal";
import SessionWarningModal from "./SessionWarningModal";
import { useIdleTimer } from "../hooks/useIdleTimer";
import { isRememberMeActive } from "../utils/authStorage";

// Code-split heavy modals & floating framer-motion widget so ERP initial dashboard paint stays fast
const CrmFloatingBubble = lazy(() => import("./CrmFloatingBubble"));
const SopModal = lazy(() => import("./SopModal"));
const BusinessProcessFlowModal = lazy(() => import("./common/BusinessProcessFlowModal"));
const CameraScannerModal = lazy(() => import("./CameraScannerModal"));
const BluetoothModal = lazy(() => import("./BluetoothModal"));
const MaintenanceRecallModal = lazy(() => import("./MaintenanceRecallModal"));

// Menu Groups untuk Pimpinan / Owner / Manajerial (Pengawasan Bisnis, Keuangan, HR & Audit)
const pimpinanNavGroups = [
    {
        id: "overview",
        label: "Ringkasan Eksekutif",
        items: [
            { path: "/dashboard", label: "Dashboard Bisnis", icon: LayoutDashboard }
        ]
    },
    {
        id: "operasional",
        label: "Operasional Servis",
        icon: Ticket,
        items: [
            { path: "/tiket-servis", label: "Tiket Servis", icon: Ticket },
            { path: "/perangkat", label: "Perangkat Pelanggan", icon: MonitorSmartphone },
            { path: "/customer", label: "Data Pelanggan", icon: Users },
            { path: "/loaner", label: "Unit Pinjaman (Loaner)", icon: Laptop },
        ]
    },
    {
        id: "logistik",
        label: "Suku Cadang & Logistik",
        icon: Wrench,
        items: [
            { path: "/sparepart", label: "Katalog Sparepart", icon: Wrench },
            { path: "/rma", label: "Klaim RMA Supplier", icon: RotateCcw },
            { path: "/supplier", label: "Direktori Supplier", icon: Building2 },
        ]
    },
    {
        id: "transaksi",
        label: "Keuangan & CRM",
        icon: FileText,
        items: [
            { path: "/invoice", label: "Invoice & Keuangan", icon: FileText },
            { path: "/retensi", label: "Retensi & CRM Pelanggan", icon: HeartHandshake },
        ]
    },
    {
        id: "knowledge",
        label: "SDM & Karyawan",
        icon: BookOpen,
        items: [
            { path: "/attendance", label: "Monitoring Presensi", icon: Clock },
            { path: "/wiki", label: "Pusat SOP & Solusi", icon: BookOpen },
            { path: "/recruitment", label: "Rekrutmen Tim (HR)", icon: UserPlus },
        ]
    },
    {
        id: "sistem",
        label: "Supervisi & Audit",
        icon: Settings,
        items: [
            { path: "/users", label: "User & Performa Tim", icon: UserCheck },
            { path: "/audit-log", label: "Log Audit Aktivitas", icon: ShieldAlert },
        ]
    }
];

// Menu Groups untuk Admin (Struktur Navigasi Collapsible Terorganisir)
const adminNavGroups = [
    {
        id: "overview",
        label: "Ringkasan",
        items: [
            { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard }
        ]
    },
    {
        id: "operasional",
        label: "Operasional Servis",
        icon: Ticket,
        items: [
            { path: "/tiket-servis", label: "Tiket Servis", icon: Ticket },
            { path: "/perangkat", label: "Perangkat Pelanggan", icon: MonitorSmartphone },
            { path: "/customer", label: "Data Pelanggan", icon: Users },
            { path: "/loaner", label: "Unit Pinjaman (Loaner)", icon: Laptop },
        ]
    },
    {
        id: "logistik",
        label: "Suku Cadang & Logistik",
        icon: Wrench,
        items: [
            { path: "/sparepart", label: "Katalog Sparepart", icon: Wrench },
            { path: "/lelang", label: "Unit Lelang & Refurbish", icon: Laptop },
            { path: "/rma", label: "Klaim RMA Supplier", icon: RotateCcw },
            { path: "/supplier", label: "Direktori Supplier", icon: Building2 },
        ]
    },
    {
        id: "transaksi",
        label: "Kasir & CRM",
        icon: FileText,
        items: [
            { path: "/invoice", label: "Invoice & Kasir", icon: FileText },
            { path: "/keuangan", label: "Kasir, OpEx & Payroll", icon: FileText },
            { path: "/retensi", label: "Retensi & CRM Pelanggan", icon: HeartHandshake },
            { path: "/whatsapp-gateway", label: "WhatsApp Gateway", icon: MessageCircle },
            { path: "/marketing", label: "Marketing & Promo", icon: Megaphone },
        ]
    },
    {
        id: "knowledge",
        label: "Knowledge & SDM",
        icon: BookOpen,
        items: [
            { path: "/attendance", label: "Presensi & Absensi", icon: Clock },
            { path: "/wiki", label: "Pusat SOP & Wiki Teknis", icon: BookOpen },
            { path: "/recruitment", label: "Rekrutmen Tim (HR)", icon: UserPlus },
        ]
    },
    {
        id: "sistem",
        label: "Pengaturan & Sistem",
        icon: Settings,
        items: [
            { path: "/users", label: "User & Performa Tim", icon: UserCheck },
            { path: "/database", label: "Cadangan Database", icon: Database },
            { path: "/audit-log", label: "Log Audit Aktivitas", icon: ShieldAlert },
        ]
    }
];

// Menu Groups untuk Teknisi
const teknisiNavGroups = [
    {
        id: "overview",
        label: "Ringkasan",
        items: [
            { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard }
        ]
    },
    {
        id: "operasional",
        label: "Operasional Servis",
        icon: Ticket,
        items: [
            { path: "/tiket-servis", label: "Tiket Servis", icon: Ticket },
        ]
    },
    {
        id: "logistik",
        label: "Suku Cadang & Logistik",
        icon: Wrench,
        items: [
            { path: "/sparepart", label: "Katalog Sparepart", icon: Wrench },
            { path: "/rma", label: "Klaim RMA Supplier", icon: RotateCcw },
        ]
    },
    {
        id: "knowledge",
        label: "Knowledge & SOP",
        icon: BookOpen,
        items: [
            { path: "/attendance", label: "Presensi & Absensi", icon: Clock },
            { path: "/wiki", label: "Pusat SOP & Wiki Teknis", icon: BookOpen },
        ]
    }
];

// Menu Groups untuk Frontman / Service Advisor / Kasir
const frontmanNavGroups = [
    {
        id: "overview",
        label: "Ringkasan",
        items: [
            { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard }
        ]
    },
    {
        id: "operasional",
        label: "Meja Pelayanan & Kasir",
        icon: Ticket,
        items: [
            { path: "/tiket-servis", label: "Tiket Servis", icon: Ticket },
            { path: "/invoice", label: "Invoice & Pembayaran", icon: FileText },
            { path: "/perangkat", label: "Perangkat Pelanggan", icon: MonitorSmartphone },
            { path: "/customer", label: "Data Pelanggan", icon: Users },
            { path: "/loaner", label: "Unit Pinjaman (Loaner)", icon: Laptop },
        ]
    },
    {
        id: "logistik",
        label: "Katalog & Stok",
        icon: Wrench,
        items: [
            { path: "/sparepart", label: "Katalog Sparepart", icon: Wrench },
        ]
    },
    {
        id: "knowledge",
        label: "Knowledge & Presensi",
        icon: BookOpen,
        items: [
            { path: "/attendance", label: "Presensi & Absensi", icon: Clock },
            { path: "/wiki", label: "Pusat SOP & Solusi", icon: BookOpen },
        ]
    }
];

// Standalone memoized clock so that ticking every second doesn't re-render Layout or child pages
const LiveClock = memo(function LiveClock() {
    const [currentTime, setCurrentTime] = useState(() => new Date());

    useEffect(() => {
        const timer = setInterval(() => {
            setCurrentTime(new Date());
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    const dayName = currentTime.toLocaleDateString("id-ID", { weekday: "long" });
    const shortDayName = currentTime.toLocaleDateString("id-ID", { weekday: "short" });
    const dateFormatted = currentTime.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric"
    });
    const shortDateFormatted = currentTime.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short"
    });
    const hours = String(currentTime.getHours()).padStart(2, "0");
    const minutes = String(currentTime.getMinutes()).padStart(2, "0");
    const seconds = String(currentTime.getSeconds()).padStart(2, "0");

    return (
        <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 bg-slate-50/90 border border-slate-200/80 rounded-xl shadow-2xs select-none backdrop-blur-xs transition-all pointer-events-auto">
            {/* Jam Digital */}
            <div className="flex items-baseline font-mono tabular-nums font-bold text-xs sm:text-sm lg:text-base text-slate-800 tracking-tight">
                <span>{hours}</span>
                <span className="text-blue-500 animate-pulse mx-0.5">:</span>
                <span>{minutes}</span>
                <span className="hidden sm:inline text-slate-500 text-2xs sm:text-xs font-normal">
                    <span className="mx-0.5">:</span>{seconds}
                </span>
            </div>

            {/* Pemisah Vertikal */}
            <span className="hidden xs:block w-px h-3.5 bg-slate-200 shrink-0" aria-hidden="true" />

            {/* Tanggal Responsif */}
            <div className="hidden xs:flex items-center text-slate-500 font-medium">
                {/* Desktop Lengkap (>= lg) */}
                <span className="hidden lg:inline text-xs truncate whitespace-nowrap">
                    {dayName}, {dateFormatted}
                </span>
                {/* Tablet Sedang (sm to lg) */}
                <span className="hidden sm:inline lg:hidden text-2xs truncate whitespace-nowrap">
                    {shortDayName}, {dateFormatted}
                </span>
                {/* Mobile Ringkas (xs to sm) */}
                <span className="inline sm:hidden text-3xs text-slate-500 font-mono truncate whitespace-nowrap">
                    {shortDateFormatted}
                </span>
            </div>
        </div>
    );
});

export default function Layout({ children }) {
    const { 
        user, 
        logout, 
        hasPermission,
        login, 
        isSessionLocked, 
        lockReason, 
        lockSession, 
        unlockSession 
    } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();

    // Responsive sidebar state: open by default on desktop (>=1024px), closed on mobile
    const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
        if (typeof window !== "undefined") {
            return window.innerWidth >= 1024;
        }
        return true;
    });
    const [showFloatingHub, setShowFloatingHub] = useState(false);

    useEffect(() => {
        if (typeof window === "undefined") return;
        let idleId = null;
        let timerId = null;
        if (typeof window.requestIdleCallback === "function") {
            idleId = window.requestIdleCallback(() => setShowFloatingHub(true), { timeout: 1400 });
            return () => window.cancelIdleCallback?.(idleId);
        }
        timerId = window.setTimeout(() => setShowFloatingHub(true), 450);
        return () => window.clearTimeout(timerId);
    }, []);
    const [isSopModalOpen, setIsSopModalOpen] = useState(false);
    const [isProcessFlowModalOpen, setIsProcessFlowModalOpen] = useState(false);
    const [maintenanceDueData, setMaintenanceDueData] = useState({ items: [], total_due: 0, urgent_count: 0 });
    const [isMaintenanceModalOpen, setIsMaintenanceModalOpen] = useState(false);
    const [isScannerOpen, setIsScannerOpen] = useState(false);
    const [isBluetoothModalOpen, setIsBluetoothModalOpen] = useState(false);
    const [sidebarCounts, setSidebarCounts] = useState({});
    const [registrationCount, setRegistrationCount] = useState(0);

    const refreshSidebarCounts = useCallback(async () => {
        try {
            const { data } = await api.get("/notifications/sidebar-counts", { skipCache: true });
            setSidebarCounts(data?.counts || {});
            setRegistrationCount(data?.registrations || 0);
        } catch { /* The menu remains usable when counts are unavailable. */ }
    }, []);

    useEffect(() => {
        const interval = setInterval(() => {
            if (document.visibilityState === "visible") refreshSidebarCounts();
        }, 60000);
        const onFocus = () => refreshSidebarCounts();
        const onVisibility = () => { if (document.visibilityState === "visible") refreshSidebarCounts(); };
        window.addEventListener("focus", onFocus);
        document.addEventListener("visibilitychange", onVisibility);
        return () => { clearInterval(interval); window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onVisibility); };
    }, [refreshSidebarCounts]);

    useRealtimeEvent(["registration:updated", "notification:new", "notification:updated", "chat:updated"], refreshSidebarCounts);

    // Idle timer untuk memonitor inaktivitas user
    const {
        isWarning: isIdleWarning,
        remainingSeconds: idleRemainingSeconds,
        resetTimer: resetIdleTimer
    } = useIdleTimer({
        timeoutMs: 30 * 60 * 1000,          // 30 menit inaktivitas total
        warningThresholdMs: 2 * 60 * 1000,  // 2 menit peringatan
        enabled: Boolean(user) && !isSessionLocked,
        onIdle: () => {
            lockSession("idle");
        }
    });

    // Perpanjang sesi dengan request refresh ke backend
    const handleExtendSession = async () => {
        try {
            const res = await api.post("/auth/refresh", { rememberMe: isRememberMeActive() });
            if (res.data?.token && res.data?.user) {
                login(res.data.user, res.data.token, isRememberMeActive());
            }
            resetIdleTimer();
            toast.success("Sesi Anda berhasil diperpanjang!");
        } catch {
            resetIdleTimer();
        }
    };

    function handleGlobalScan(decodedText) {
        setIsScannerOpen(false);
        const code = decodedText.trim();

        let cleanCode = code;
        try {
            if (cleanCode.startsWith("http://") || cleanCode.startsWith("https://")) {
                const parsed = new URL(cleanCode);
                const searchParam = parsed.searchParams.get("search") || parsed.searchParams.get("nomor_tiket") || parsed.searchParams.get("tiket") || parsed.searchParams.get("q");
                if (searchParam) {
                    cleanCode = searchParam.trim();
                } else {
                    const segments = parsed.pathname.split("/").filter(Boolean);
                    if (segments.length > 0) {
                        cleanCode = segments[segments.length - 1];
                    }
                }
                // If scanned full app URL, navigate directly to path and query
                if (parsed.origin === window.location.origin) {
                    navigate(`${parsed.pathname}${parsed.search}`);
                    toast.success(`Berhasil memindai: ${cleanCode}`);
                    return;
                }
            }
        } catch (_) {}

        // Smart route heuristics
        if (location.pathname.startsWith("/sparepart") || cleanCode.startsWith("PRT-") || cleanCode.startsWith("SP-") || cleanCode.startsWith("SKU-")) {
            if (!hasPermission("inventory.view")) {
                toast.error("Anda tidak memiliki akses ke katalog sparepart.");
                return;
            }
            navigate(`/sparepart?search=${encodeURIComponent(cleanCode)}`);
        } else {
            if (!hasPermission("tickets.view")) {
                toast.error("Anda tidak memiliki akses ke tiket servis.");
                return;
            }
            navigate(`/tiket-servis?search=${encodeURIComponent(cleanCode)}`);
        }
        toast.success(`Berhasil memindai: ${cleanCode}`);
    }

    // Periodic maintenance recall fetch across the app (Hanya untuk Admin / Front Office / Pimpinan)
    const canAccessCrm = hasPermission("crm.view");
    const fetchMaintenance = useCallback(async () => {
        if (!canAccessCrm) return;
        try {
            const res = await api.get("/tiket-servis/maintenance/due");
            if (res.data) {
                setMaintenanceDueData(res.data);
            }
        } catch (_) {}
    }, [canAccessCrm]);

    useEffect(() => {
        fetchMaintenance();
        // Slow fallback (180s)
        const interval = setInterval(() => {
            if (document.visibilityState === "visible") {
                fetchMaintenance();
            }
        }, 180000);

        return () => clearInterval(interval);
    }, [fetchMaintenance]);

    // Real-Time SSE: Segera perbarui status perawatan jika tiket diperbarui
    useRealtimeEvent(["tiket:updated", "tiket:created"], () => {
        fetchMaintenance();
    });

    // Close mobile menu on route change, but retain desktop state
    useEffect(() => {
        if (typeof window !== "undefined" && window.innerWidth < 1024) {
            setIsSidebarOpen(false);
        }
        refreshSidebarCounts();
    }, [location.pathname, refreshSidebarCounts]);

    // Handle resize adjustments
    useEffect(() => {
        function handleResize() {
            if (window.innerWidth < 1024 && isSidebarOpen) {
                // If transitioning to small screen, close overlay drawer
                setIsSidebarOpen(false);
            }
        }
        window.addEventListener("resize", handleResize);
        return () => window.removeEventListener("resize", handleResize);
    }, [isSidebarOpen]);

    const navGroups = useMemo(() => {
        const permissionForPath = {
            "/dashboard": "dashboard.view", "/tiket-servis": "tickets.view", "/perangkat": "devices.view",
            "/customer": "customers.view", "/loaner": "loaners.view", "/sparepart": "inventory.view",
            "/rma": "suppliers.view", "/supplier": "suppliers.view", "/invoice": "invoices.view",
            "/keuangan": "invoices.view", "/lelang": "inventory.view", "/whatsapp-gateway": "crm.view",
            "/retensi": "crm.view", "/marketing": "marketing.view", "/attendance": "attendance.self", "/wiki": "wiki.view",
            "/recruitment": "recruitment.view", "/users": "roles.manage", "/database": "system.database",
            "/audit-log": "audit.view", "/roles": "roles.manage"
        };
        const groups = adminNavGroups.map(group => ({ ...group, items: group.items.filter(item => item.path === "/users" ? user?.is_super_admin : item.path === "/attendance" ? ["attendance.self", "attendance.review", "attendance.adjust", "attendance.policy"].some(hasPermission) : item.path === "/wiki" ? ["wiki.view", "sop.view"].some(hasPermission) : hasPermission(permissionForPath[item.path])) })).filter(group => group.items.length);
        groups.push({ id: "komunikasi", label: "Komunikasi", icon: MessageCircle, items: [{ path: "/chat", label: "Chat Tim", icon: MessageCircle }] });
        if (user?.is_super_admin) {
            const system = groups.find(group => group.id === "sistem");
            if (system) system.items.push({ path: "/roles", label: "Peran & Hak Akses", icon: KeyRound });
        }
        return groups;
    }, [hasPermission, user?.is_super_admin]);
    const visibleSidebarCount = navGroups.reduce((total, group) => total + group.items.reduce((sum, item) => sum + (sidebarCounts[item.path] || 0), 0), 0);

    const mobileNavItems = useMemo(() => {
        const available = navGroups.flatMap(group => group.items);
        if (hasPermission("tickets.intake")) {
            available.push({ path: "/tiket-servis/tambah", label: "Baru", icon: Plus });
        }
        const byPath = new Map(available.map(item => [item.path, item]));
        const preferred = ["/dashboard", "/tiket-servis", "/tiket-servis/tambah", "/invoice", "/sparepart", "/wiki"];
        const ordered = [...preferred.map(path => byPath.get(path)).filter(Boolean), ...available];
        return ordered.filter((item, index) => ordered.findIndex(candidate => candidate.path === item.path) === index).slice(0, 4);
    }, [navGroups, hasPermission]);

    // Collapsible Groups state: open by default for core daily groups
    const [openGroups, setOpenGroups] = useState({
        operasional: true,
        logistik: true,
        transaksi: true,
        knowledge: false,
        sistem: false
    });

    const toggleGroup = (groupId) => {
        setOpenGroups(prev => ({
            ...prev,
            [groupId]: !prev[groupId]
        }));
    };

    // Auto-expand group if current route is within it
    useEffect(() => {
        navGroups.forEach(group => {
            if (group.id !== "overview" && group.items) {
                const hasActive = group.items.some(item => location.pathname.startsWith(item.path));
                if (hasActive) {
                    setOpenGroups(prev => ({ ...prev, [group.id]: true }));
                }
            }
        });
    }, [location.pathname, navGroups]);

    function handleLogout(reason) {
        logout();
        const search = reason ? `?reason=${reason}` : "";
        navigate(`/login${search}`);
    }

    return (
        <div className="flex h-[100dvh] print:h-auto bg-slate-50 overflow-hidden print:overflow-visible font-sans">
            {/* Mobile / Tablet backdrop */}
            {isSidebarOpen && (
                <div 
                    className="fixed inset-0 bg-slate-900/30 backdrop-blur-xs z-40 lg:hidden transition-opacity"
                    onClick={() => setIsSidebarOpen(false)}
                />
            )}

            {/* Sidebar (Fully Toggleable on Desktop & Mobile) */}
            <aside 
                className={`fixed lg:static inset-y-0 left-0 z-50 bg-white border-r border-slate-200 flex flex-col pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] transition-transform duration-200 ease-out print:hidden ${
                    isSidebarOpen 
                        ? "w-72 max-w-[85vw] translate-x-0 shadow-lg lg:shadow-none" 
                        : "-translate-x-full lg:hidden"
                }`}
            >
                {/* Sidebar Brand Header */}
                <div className="flex items-center justify-between p-5 h-16 border-b border-slate-100 shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <img
                            src="/logo-yangversa-64.png"
                            alt="Yangversa Computer"
                            decoding="async"
                            className="w-9 h-9 object-contain shrink-0"
                            width="36"
                            height="36"
                        />
                        <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 tracking-tight leading-tight font-display truncate">Yangversa</div>
                            <p className="text-2xs text-slate-500 font-medium tracking-wide truncate">Workshop Platform</p>
                        </div>
                    </div>
                    {/* Toggle button to close sidebar */}
                    <button 
                        className="p-1.5 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                        onClick={() => setIsSidebarOpen(false)}
                        title="Tutup Menu Sidebar"
                        aria-label="Tutup Menu Sidebar"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Sidebar Nav (Collapsible Navigation Grouping) */}
                <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1 custom-scrollbar">
                    {navGroups.map((group) => {
                        // Overview standalone items (e.g. Dashboard)
                        if (group.id === "overview") {
                            return group.items.map((item) => {
                                const Icon = item.icon;
                                const isActive = location.pathname === item.path;
                                return (
                                    <Link
                                        key={item.path}
                                        to={item.path}
                                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all mb-2 ${
                                            isActive
                                                ? "bg-blue-600 text-white shadow-xs"
                                                : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                                        }`}
                                    >
                                        <Icon className={`w-4 h-4 ${isActive ? "text-white" : "text-slate-500"}`} />
                                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                                        {sidebarCounts[item.path] > 0 && <span className="shrink-0 rounded-full bg-rose-600 px-1.5 py-0.5 text-3xs font-bold tabular-nums text-white" aria-label={`${sidebarCounts[item.path]} perlu perhatian`}>{sidebarCounts[item.path] > 99 ? "99+" : sidebarCounts[item.path]}</span>}
                                    </Link>
                                );
                            });
                        }

                        // Collapsible Group
                        const GroupIcon = group.icon;
                        const isOpen = openGroups[group.id] !== false;
                        const hasActiveChild = group.items.some(item => location.pathname.startsWith(item.path));
                        const groupCount = group.items.reduce((total, item) => total + (sidebarCounts[item.path] || 0), 0);

                        return (
                            <div key={group.id} className="pt-2">
                                <button
                                    type="button"
                                    onClick={() => toggleGroup(group.id)}
                                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-2xs font-bold uppercase tracking-wider transition-colors cursor-pointer group ${
                                        hasActiveChild 
                                            ? "text-blue-600 hover:bg-blue-50/60" 
                                            : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/60"
                                    }`}
                                >
                                    <div className="flex min-w-0 items-center gap-2">
                                        <GroupIcon className={`w-3.5 h-3.5 ${hasActiveChild ? "text-blue-600" : "text-slate-500 group-hover:text-slate-700"}`} />
                                        <span className="truncate">{group.label}</span>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5 text-slate-500 group-hover:text-slate-700 transition-transform">
                                        {groupCount > 0 && <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-3xs font-bold tabular-nums text-white">{groupCount > 99 ? "99+" : groupCount}</span>}
                                        {isOpen ? (
                                            <ChevronDown className="w-3.5 h-3.5" />
                                        ) : (
                                            <ChevronRight className="w-3.5 h-3.5" />
                                        )}
                                    </div>
                                </button>

                                {isOpen && (
                                    <div className="space-y-0.5 mt-1 pl-2.5 ml-2 border-l border-slate-200/90 accordion-surface">
                                        {group.items.map((item) => {
                                            const Icon = item.icon;
                                            const isActive = location.pathname.startsWith(item.path);
                                            return (
                                                <React.Fragment key={item.path}>
                                                <Link
                                                    to={item.path}
                                                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                                                        isActive
                                                            ? "bg-blue-50 text-blue-600 font-bold border border-blue-100 shadow-2xs"
                                                            : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                                                    }`}
                                                >
                                                    <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-blue-600" : "text-slate-500"}`} />
                                                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                                                    {sidebarCounts[item.path] > 0 && <span className="shrink-0 rounded-full bg-rose-600 px-1.5 py-0.5 text-3xs font-bold tabular-nums text-white" aria-label={`${sidebarCounts[item.path]} perlu perhatian`}>{sidebarCounts[item.path] > 99 ? "99+" : sidebarCounts[item.path]}</span>}
                                                </Link>
                                                {item.path === "/tiket-servis" && registrationCount > 0 && hasPermission("tickets.intake") && (
                                                    <Link to="/tiket-servis/tambah#pendaftaran-qr" className="ml-6 flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50">
                                                        <span className="truncate">Periksa pendaftaran QR</span>
                                                        <span className="shrink-0 rounded-full bg-blue-600 px-1.5 py-0.5 text-3xs font-bold text-white">{registrationCount > 99 ? "99+" : registrationCount}</span>
                                                    </Link>
                                                )}
                                                </React.Fragment>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </nav>

                {/* Quick SOP & Process Flow Pocket Guides */}
                <div className="px-4 py-2 border-t border-slate-100 shrink-0 space-y-1.5">
                    <button type="button" onClick={() => { setIsSidebarOpen(false); setIsBluetoothModalOpen(true); }} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-700 sm:hidden"><Bluetooth className="h-4 w-4 shrink-0" /> Bluetooth</button>
                    <button
                        type="button"
                        onClick={() => setIsProcessFlowModalOpen(true)}
                        className="w-full flex items-center justify-between px-3 py-2 bg-gradient-to-r from-blue-50/90 to-indigo-50/90 hover:from-blue-100 hover:to-indigo-100 border border-blue-200/80 rounded-xl text-blue-900 transition-colors shadow-2xs group cursor-pointer"
                    >
                        <div className="flex items-center gap-2.5">
                            <Layers className="w-4 h-4 text-blue-600" />
                            <span className="text-xs font-semibold text-blue-950">Alur Proses Servis</span>
                        </div>
                        <span className="text-3xs font-extrabold bg-blue-600 text-white px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
                            FLOW
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setIsSopModalOpen(true)}
                        className="w-full flex items-center justify-between px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-800 transition-colors shadow-2xs group cursor-pointer"
                    >
                        <div className="flex items-center gap-2.5">
                            <BookOpen className="w-4 h-4 text-slate-600" />
                            <span className="text-xs font-semibold text-slate-800">Panduan Standar Layanan</span>
                        </div>
                        <span className="text-3xs font-bold bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
                            SOP
                        </span>
                    </button>
                </div>

                {/* User Info & Profile card */}
                <div className="p-4 border-t border-slate-100 shrink-0">
                    <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3.5 flex flex-col gap-3">
                        <div className="flex items-center gap-3">
                            <UserAvatar user={user} size="w-9 h-9" textSize="text-xs" rounded="rounded-xl" />
                            <div className="flex-1 min-w-0">
                                <p className="font-bold text-slate-900 text-xs truncate">{user?.nama}</p>
                                <p className="text-2xs text-slate-500 capitalize truncate">
                                    {user?.roles?.map(role => role.name).join(", ") || user?.role}
                                </p>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <Link
                                to="/profile"
                                className="flex items-center justify-center gap-1.5 w-full py-1.5 px-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                            >
                                <UserIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                <span className="whitespace-nowrap">Profil</span>
                            </Link>
                            <button
                                onClick={handleLogout}
                                className="flex items-center justify-center gap-1.5 w-full py-1.5 px-2 bg-white hover:bg-red-50 text-slate-700 hover:text-red-600 border border-slate-200 hover:border-red-200 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
                            >
                                <LogOut className="w-3.5 h-3.5 text-slate-500 hover:text-red-500 shrink-0" />
                                <span className="whitespace-nowrap">Keluar</span>
                            </button>
                        </div>
                    </div>
                </div>
            </aside>

            {/* Main Content Area */}
            <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-slate-50 print:bg-white print:overflow-visible">
                {/* Global Top Navbar */}
                <header className="relative flex items-center justify-between min-h-[4rem] h-[calc(4rem+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] px-3.5 sm:px-6 bg-white border-b border-slate-200 shrink-0 print:hidden z-10 gap-2 sm:gap-4">
                    {/* Left: Sidebar Toggle & Page Title */}
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0 max-w-[32%] sm:max-w-[35%] md:max-w-[38%] shrink-0 z-10">
                        <button 
                            type="button"
                            className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors border border-slate-200 shrink-0 cursor-pointer"
                            onClick={() => setIsSidebarOpen(prev => !prev)}
                            title={isSidebarOpen ? "Tutup Sidebar Menu" : "Buka Sidebar Menu"}
                            aria-label={isSidebarOpen ? "Tutup sidebar" : `Buka sidebar${visibleSidebarCount ? `, ${visibleSidebarCount} perlu perhatian` : ""}`}
                        >
                            <Menu className="w-5 h-5" />
                            {!isSidebarOpen && visibleSidebarCount > 0 && <span className="absolute -right-1.5 -top-1.5 flex min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-3xs font-bold leading-4 text-white" aria-hidden="true">{visibleSidebarCount > 99 ? "99+" : visibleSidebarCount}</span>}
                        </button>

                        {/* Mobile Title View */}
                        <div className="flex md:hidden items-center gap-1.5 min-w-0">
                            <span className="text-sm font-bold text-slate-900 tracking-tight truncate">
                                {location.pathname.startsWith("/dashboard") && "Dashboard"}
                                {location.pathname.startsWith("/customer") && "Pelanggan"}
                                {location.pathname.startsWith("/perangkat") && "Perangkat"}
                                {location.pathname === "/tiket-servis/tambah" && "Tiket Baru"}
                                {location.pathname.startsWith("/tiket-servis") && location.pathname !== "/tiket-servis/tambah" && "Tiket Servis"}
                                {location.pathname.startsWith("/loaner") && "Unit Pinjaman"}
                                {location.pathname.startsWith("/retensi") && "Retensi CRM"}
                                {location.pathname.startsWith("/marketing") && "Marketing"}
                                {location.pathname.startsWith("/sparepart") && "Sparepart"}
                                {location.pathname.startsWith("/rma") && "Klaim RMA"}
                                {location.pathname.startsWith("/supplier") && "Supplier"}
                                {location.pathname.startsWith("/invoice") && "Invoice"}
                                {location.pathname.startsWith("/wiki") && "SOP & Wiki"}
                                {location.pathname.startsWith("/recruitment") && "Rekrutmen"}
                                {location.pathname.startsWith("/users") && "User"}
                                {location.pathname.startsWith("/roles") && "Peran & Akses"}
                                {location.pathname.startsWith("/database") && "Database"}
                                {location.pathname.startsWith("/audit-log") && "Audit Log"}
                                {location.pathname.startsWith("/attendance") && "Presensi"}
                                {location.pathname.startsWith("/chat") && "Chat Tim"}
                                {location.pathname.startsWith("/profile") && "Profil"}
                                {!["/dashboard", "/customer", "/perangkat", "/tiket-servis", "/loaner", "/retensi", "/marketing", "/sparepart", "/rma", "/supplier", "/invoice", "/wiki", "/recruitment", "/users", "/roles", "/database", "/audit-log", "/attendance", "/chat", "/profile"].some(p => location.pathname.startsWith(p)) && "YVS Computer"}
                            </span>
                        </div>

                        {/* Desktop Breadcrumbs */}
                        <div className="hidden md:flex items-center gap-1.5 sm:gap-2 text-xs font-semibold text-slate-600 min-w-0 overflow-hidden">
                            <span className="text-slate-600 uppercase tracking-wider text-2xs font-bold shrink-0">Workshop</span>
                            <span className="text-slate-400 shrink-0" aria-hidden="true">/</span>
                            <span className="text-slate-800 text-xs sm:text-sm font-bold tracking-tight truncate">
                                {location.pathname.startsWith("/dashboard") && "Dashboard"}
                                {location.pathname.startsWith("/customer") && "Data Pelanggan"}
                                {location.pathname.startsWith("/perangkat") && "Data Perangkat"}
                                {location.pathname.startsWith("/tiket-servis") && "Tiket Servis"}
                                {location.pathname.startsWith("/loaner") && "Unit Pinjaman"}
                                {location.pathname.startsWith("/retensi") && "Retensi & CRM Pelanggan"}
                                {location.pathname.startsWith("/marketing") && "Marketing & Promosi"}
                                {location.pathname.startsWith("/sparepart") && "Katalog Sparepart"}
                                {location.pathname.startsWith("/rma") && "Klaim RMA Supplier"}
                                {location.pathname.startsWith("/supplier") && "Direktori Supplier"}
                                {location.pathname.startsWith("/invoice") && "Faktur & Pembayaran"}
                                {location.pathname.startsWith("/wiki") && "Pusat SOP & Knowledge Base"}
                                {location.pathname.startsWith("/recruitment") && "Pusat Rekrutmen Tim"}
                                {location.pathname.startsWith("/users") && "User & Performa"}
                                {location.pathname.startsWith("/roles") && "Peran & Hak Akses"}
                                {location.pathname.startsWith("/database") && "Cadangan Database"}
                                {location.pathname.startsWith("/audit-log") && "Log Audit Aktivitas (Anti-Fraud)"}
                                {location.pathname.startsWith("/attendance") && "Presensi & Absensi Karyawan"}
                                {location.pathname.startsWith("/chat") && "Chat Internal Tim"}
                                {location.pathname.startsWith("/profile") && "Profil Akun"}
                                {!["/dashboard", "/customer", "/perangkat", "/tiket-servis", "/loaner", "/retensi", "/marketing", "/sparepart", "/rma", "/supplier", "/invoice", "/wiki", "/recruitment", "/users", "/roles", "/database", "/audit-log", "/attendance", "/chat", "/profile"].some(p => location.pathname.startsWith(p)) && "YVS Computer"}
                            </span>
                        </div>
                    </div>

                    {/* Center: Live Clock (Mathematically dead-center on all viewports) */}
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center z-20 pointer-events-none">
                        <LiveClock />
                    </div>

                    {/* Right: Quick Action Button & Notification Bell */}
                    <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
                        {/* Interactive Business Flow / SOP Guide Help Button */}
                        <button
                            type="button"
                            onClick={() => setIsProcessFlowModalOpen(true)}
                            className="hidden sm:inline-flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto px-0 sm:px-3 bg-gradient-to-r from-blue-50 to-indigo-50 hover:from-blue-100 hover:to-indigo-100 text-blue-700 border border-blue-200/80 rounded-xl text-xs font-bold transition-all shadow-2xs shrink-0 cursor-pointer whitespace-nowrap"
                            title="Panduan Interaktif Alur Proses Bisnis & SOP YVS Computer"
                            aria-label="Panduan Alur Proses"
                        >
                            <HelpCircle className="w-4 h-4 text-blue-600 shrink-0" />
                            <span className="hidden sm:inline whitespace-nowrap">Alur Proses</span>
                        </button>

                        {/* Quick Camera QR / Barcode Scanner */}
                        {(hasPermission("tickets.view") || hasPermission("inventory.view")) && <button
                            type="button"
                            onClick={() => setIsScannerOpen(true)}
                            className="inline-flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto px-0 sm:px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-200 rounded-xl text-xs font-semibold transition-all shadow-2xs shrink-0 cursor-pointer whitespace-nowrap"
                            title="Pindai QR Tiket atau Barcode Sparepart dengan Kamera"
                            aria-label="Pindai QR"
                        >
                            <QrCode className="w-4 h-4 text-blue-600 shrink-0" />
                            <span className="hidden sm:inline whitespace-nowrap">Scan QR</span>
                        </button>}

                        {/* Quick Bluetooth Diagnostics / Thermal Printer */}
                        <button
                            type="button"
                            onClick={() => setIsBluetoothModalOpen(true)}
                            className="hidden sm:inline-flex items-center justify-center gap-1.5 h-9 w-9 sm:w-auto px-0 sm:px-3 bg-blue-50/70 hover:bg-blue-100 text-blue-700 border border-blue-200/70 rounded-xl text-xs font-semibold transition-all shadow-2xs shrink-0 cursor-pointer whitespace-nowrap"
                            title="Diagnostik Bluetooth & Printer Thermal"
                            aria-label="Bluetooth"
                        >
                            <Bluetooth className="w-4 h-4 text-blue-600 shrink-0" />
                            <span className="hidden sm:inline whitespace-nowrap">Bluetooth</span>
                        </button>

                        <NotificationBell />
                        {hasPermission("tickets.intake") && (
                            <Link
                                to="/tiket-servis/tambah"
                                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 sm:px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-all shadow-xs shrink-0 whitespace-nowrap"
                                title="Buat Tiket Servis Baru"
                            >
                                <Plus className="w-3.5 h-3.5 shrink-0" />
                                <span className="whitespace-nowrap">Tiket Baru</span>
                            </Link>
                        )}
                    </div>
                </header>

                {/* In-flow Connectivity Notice (Visible ONLY when offline, within layout flow, zero overlap) */}
                <ConnectivityBanner />

                {/* Page Content Scroll Container (With robust safe-area & mobile bottom nav clearance) */}
                <div className="flex-1 overflow-auto p-3.5 sm:p-6 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] lg:pb-6 print:p-0 print:overflow-visible custom-scrollbar overscroll-y-contain">
                    <div className="w-full space-y-6 print:space-y-0">
                        {children}
                    </div>
                </div>
            </main>

            {/* Mobile Bottom Navigation Bar (Screens < 1024px) */}
            <nav className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-md border-t border-slate-200/90 z-30 lg:hidden safe-bottom-nav shadow-[0_-4px_20px_rgba(0,0,0,0.04)] print:hidden">
                <div className="flex items-center justify-around h-16 px-2 max-w-lg mx-auto">
                    {mobileNavItems.map(item => {
                        const Icon = item.icon;
                        const isNew = item.path === "/tiket-servis/tambah";
                        const active = isNew ? location.pathname === item.path : location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
                        const label = { "/dashboard": "Home", "/tiket-servis": "Tiket", "/sparepart": "Sparepart", "/wiki": "SOP Wiki", "/invoice": "Invoice" }[item.path] || item.label;
                        return <Link
                            key={item.path}
                            to={item.path}
                            className={`flex flex-col items-center justify-center flex-1 py-1 transition-transform active:scale-95 duration-75 ${active ? "text-blue-600 font-bold" : "text-slate-500 hover:text-slate-900 font-medium"}`}
                            title={item.label}
                        >
                            {isNew ? <div className="w-8 h-8 rounded-xl bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shadow-xs mb-0.5"><Icon className="w-4 h-4 stroke-[2.5]" /></div> : <Icon className="w-5 h-5 mb-0.5" />}
                            <span className={`text-3xs tracking-tight ${isNew ? "font-semibold text-blue-600" : ""}`}>{label}</span>
                        </Link>;
                    })}

                    {/* Menu Drawer Toggle */}
                    <button
                        type="button"
                        onClick={() => setIsSidebarOpen(true)}
                        className={`flex flex-col items-center justify-center flex-1 py-1 transition-transform active:scale-95 duration-75 cursor-pointer ${
                            isSidebarOpen ? "text-blue-600 font-bold" : "text-slate-500 hover:text-slate-900 font-medium"
                        }`}
                    >
                        <span className="relative"><Menu className="w-5 h-5 mb-0.5" />{!isSidebarOpen && visibleSidebarCount > 0 && <span className="absolute -right-2 -top-1.5 h-2.5 w-2.5 rounded-full border border-white bg-rose-600" aria-hidden="true" />}</span>
                        <span className="text-3xs tracking-tight">Menu</span>
                    </button>
                </div>
            </nav>

            {/* In-App SOP Pocket Book Modal (Lazy Loaded) */}
            {isSopModalOpen && (
                <Suspense fallback={null}>
                    <SopModal isOpen={isSopModalOpen} onClose={() => setIsSopModalOpen(false)} />
                </Suspense>
            )}

            {/* Interactive Business Flow / SOP Guide Modal (Lazy Loaded) */}
            {isProcessFlowModalOpen && (
                <Suspense fallback={null}>
                    <BusinessProcessFlowModal 
                        isOpen={isProcessFlowModalOpen} 
                        onClose={() => setIsProcessFlowModalOpen(false)} 
                    />
                </Suspense>
            )}

            {/* In-Browser Camera QR & Barcode Scanner Modal (Lazy Loaded) */}
            {isScannerOpen && (
                <Suspense fallback={null}>
                    <CameraScannerModal
                        isOpen={isScannerOpen}
                        onClose={() => setIsScannerOpen(false)}
                        onScan={handleGlobalScan}
                        title="Pindai Kamera Langsung"
                        subtitle="Arahkan kamera ke QR tiket servis atau barcode fisik suku cadang"
                    />
                </Suspense>
            )}

            {/* Bluetooth Diagnostics & Thermal Printer Modal (Lazy Loaded) */}
            {isBluetoothModalOpen && (
                <Suspense fallback={null}>
                    <BluetoothModal
                        isOpen={isBluetoothModalOpen}
                        onClose={() => setIsBluetoothModalOpen(false)}
                    />
                </Suspense>
            )}

            {/* Maintenance Recall Modal (Khusus Admin / Front Office / Pimpinan dengan Hak Akses CRM) */}
            {canAccessCrm && isMaintenanceModalOpen && (
                <Suspense fallback={null}>
                    <MaintenanceRecallModal
                        isOpen={isMaintenanceModalOpen}
                        onClose={() => setIsMaintenanceModalOpen(false)}
                    />
                </Suspense>
            )}

            {/* Quick Hub Floating Widget (CRM Recall & Chat Tim): Lazy-mounted past initial paint */}
            {showFloatingHub && Boolean(user) && !(isSidebarOpen && typeof window !== "undefined" && window.innerWidth < 1024) && (
                <Suspense fallback={null}>
                    <CrmFloatingBubble 
                        canAccessCrm={canAccessCrm}
                        maintenanceDueData={maintenanceDueData}
                        unreadChatCount={sidebarCounts["/chat"] || 0}
                        onOpenRecallModal={() => setIsMaintenanceModalOpen(true)}
                    />
                </Suspense>
            )}

            {/* Modal Peringatan Inaktivitas Sebelum Terkunci */}
            <SessionWarningModal
                isOpen={isIdleWarning && !isSessionLocked}
                remainingSeconds={idleRemainingSeconds}
                onExtend={handleExtendSession}
                onLockNow={() => lockSession("idle")}
            />

            {/* In-App Re-login Modal (Sesi Kedaluwarsa / Sesi Terkunci) */}
            <ReloginModal
                isOpen={isSessionLocked}
                reason={lockReason}
                onSuccess={() => {
                    unlockSession();
                    resetIdleTimer();
                }}
                onLogout={() => handleLogout(lockReason)}
            />
        </div>
    );
}
