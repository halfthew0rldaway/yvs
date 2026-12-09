import { useState, useEffect, useMemo, useCallback, useTransition, useDeferredValue, memo } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import useRealtimeEvent from "../../hooks/useRealtime";
import api from "../../services/api";
import { 
    Plus, 
    Ticket, 
    ArrowRight, 
    Search, 
    X, 
    Calendar,
    ArrowUpDown,
    Clock,
    Award,
    Zap,
    AlertTriangle,
    ShieldAlert,
    Laptop,
    Send,
    Wrench,
    QrCode,
    RotateCcw,
    Camera,
    ShieldCheck
} from "lucide-react";
import toast from "react-hot-toast";
import TableContainer from "../../components/common/TableContainer";
import Pagination from "../../components/common/Pagination";
import TableEmptyState from "../../components/common/TableEmptyState";
import TableLoadingState from "../../components/common/TableLoadingState";
import SlaBadge from "../../components/SlaBadge";
import TicketQrModal from "../../components/TicketQrModal";
import CameraScannerModal from "../../components/CameraScannerModal";
import FilterPopover from "../../components/FilterPopover";
import { loadPersistedFilters, savePersistedFilters, subscribeFilterReset } from "../../utils/filterPersistence";
import { getSpecialtyMeta, normalizeSpecialties } from "../../utils/technicianSpecialties";

const STATUS_LABELS = {
    diterima: { label: "Diterima", color: "bg-blue-50 text-blue-700 border-blue-200", dotColor: "bg-blue-500" },
    didiagnosis: { label: "Didiagnosis", color: "bg-purple-50 text-purple-700 border-purple-200", dotColor: "bg-purple-500" },
    menunggu_persetujuan: { label: "Menunggu Persetujuan", color: "bg-amber-50 text-amber-700 border-amber-200", dotColor: "bg-amber-500" },
    disetujui: { label: "Disetujui", color: "bg-emerald-50 text-emerald-700 border-emerald-200", dotColor: "bg-emerald-500" },
    dalam_perbaikan: { label: "Dalam Perbaikan", color: "bg-indigo-50 text-indigo-700 border-indigo-200", dotColor: "bg-indigo-500" },
    selesai: { label: "Selesai", color: "bg-emerald-50 text-emerald-700 border-emerald-200", dotColor: "bg-emerald-500" },
    diambil: { label: "Diambil", color: "bg-slate-50 text-slate-700 border-slate-200", dotColor: "bg-slate-400" },
    dibatalkan: { label: "Dibatalkan", color: "bg-rose-50 text-rose-600 border-rose-200", dotColor: "bg-rose-500" },
};

// Memoized Table Row Component
const TiketRow = memo(function TiketRow({ tiket, onNavigate, onSelectQr }) {
    const { hasPermission } = useAuth();
    return (
        <tr 
            onClick={(e) => {
                if (e.target.closest('button, a, input, select, textarea, label, [role="button"]')) return;
                onNavigate(tiket.id);
            }}
            className="hover:bg-blue-50/40 cursor-pointer transition-colors group"
        >
            <td className="px-6 py-3.5 align-middle font-mono font-bold text-slate-700">
                <div className="flex items-center gap-2">
                    <span>{tiket.nomor_tiket}</span>
                    <button
                        type="button"
                        onClick={() => onSelectQr(tiket)}
                        className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                        title="Lihat & Cetak QR Code Label Unit"
                    >
                        <QrCode className="w-3.5 h-3.5" />
                    </button>
                </div>
            </td>
            <td className="px-6 py-3.5 align-middle text-slate-600 font-medium">
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                        {tiket.created_at
                            ? new Date(tiket.created_at).toLocaleDateString("id-ID", {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                              })
                            : "-"}
                    </span>
                </div>
            </td>
            <td className="px-6 py-3.5 align-middle font-medium text-slate-900">
                <span className="truncate max-w-[180px] block" title={tiket.perangkat?.customer?.nama || "-"}>
                    {tiket.perangkat?.customer?.nama || "-"}
                </span>
            </td>
            <td className="px-6 py-3.5 align-middle text-slate-600">
                <div className="flex items-center gap-1.5 flex-nowrap whitespace-nowrap">
                    <span className="truncate max-w-[200px]" title={`${tiket.perangkat?.merek || ""} ${tiket.perangkat?.model || ""}`}>
                        {tiket.perangkat?.merek} {tiket.perangkat?.model}
                    </span>
                </div>
            </td>
            <td className="px-6 py-3.5 align-middle">
                <SlaBadge tiket={tiket} />
            </td>
            <td className="px-6 py-3.5 align-middle text-slate-700 font-medium whitespace-nowrap">
                {tiket.teknisi?.nama ? (
                    <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-3xs font-bold inline-flex items-center justify-center shrink-0">
                            {tiket.teknisi.nama.charAt(0)}
                        </span>
                        <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-slate-800 font-semibold text-xs">
                                {tiket.teknisi.nama.split("(")[0].trim()}
                            </span>
                            {tiket.teknisi.nama.includes("(") && (
                                <span className="text-slate-400 text-3xs font-normal">
                                    ({tiket.teknisi.nama.split("(")[1]?.replace(")", "")})
                                </span>
                            )}
                        </div>
                    </div>
                ) : (
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-3xs font-medium text-slate-400 bg-slate-50 border border-dashed border-slate-200">
                            Belum Ditugaskan
                        </span>
                        {normalizeSpecialties(tiket.recommended_specialties).map((spec) => (
                            <span key={spec} className={`px-1.5 py-0.5 rounded text-3xs font-semibold border ${getSpecialtyMeta(spec).badgeClass}`}>
                                {spec}
                            </span>
                        ))}
                    </div>
                )}
            </td>
            <td className="px-6 py-3.5 align-middle">
                <div className="flex items-center gap-1.5 flex-nowrap whitespace-nowrap select-none">
                    <span className={`inline-flex items-center gap-1.5 w-[148px] px-2.5 py-0.5 rounded-md text-xs font-semibold border ${STATUS_LABELS[tiket.status]?.color || "bg-slate-100 text-slate-600 border-slate-200"} shrink-0`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${STATUS_LABELS[tiket.status]?.dotColor || 'bg-current'} shrink-0`} />
                        <span className="truncate">{STATUS_LABELS[tiket.status]?.label || tiket.status}</span>
                    </span>
                    {tiket.is_garansi_claim && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-3xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0" title={`Klaim Garansi Retur dari #${tiket.parent_tiket?.nomor_tiket || 'Lama'}`}>
                            <ShieldCheck className="w-3 h-3 text-indigo-600" />
                            <span>Garansi</span>
                        </span>
                    )}
                    {tiket.checklist_qc?.passed_qc && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-3xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0" title="Telah Lulus Quality Control (QC)">
                            <Award className="w-3 h-3 text-emerald-600" />
                            <span>QC</span>
                        </span>
                    )}
                    {tiket.is_revisi_acc && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-3xs font-bold bg-rose-50 text-rose-700 border border-rose-200 shrink-0" title={`Pernah 1x Revisi ACC: ${tiket.alasan_revisi_acc || '-'}`}>
                            <RotateCcw className="w-3 h-3 text-rose-600" />
                            <span>Revisi</span>
                        </span>
                    )}
                    {hasPermission("crm.view") && tiket.warranty_status?.status === "aktif" && tiket.warranty_status?.sisaHari <= 7 && tiket.warranty_status?.sisaHari >= 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-3xs font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0" title={`Masa Garansi Tersisa ${tiket.warranty_status.sisaHari} Hari`}>
                            <Clock className="w-3 h-3 text-amber-700" />
                            <span>H-{tiket.warranty_status.sisaHari}</span>
                        </span>
                    )}
                </div>
            </td>
            <td className="px-6 py-3.5 align-middle text-right">
                <div className="flex items-center justify-end">
                    <Link
                        to={`/tiket-servis/${tiket.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors font-semibold text-xs border border-transparent hover:border-blue-100 cursor-pointer"
                    >
                        <span>Detail</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </Link>
                </div>
            </td>
        </tr>
    );
});

/* ------------------------------------------------------------------ */
/* Mobile Card View (< sm) for the ticket queue                        */
/* ------------------------------------------------------------------ */
const TiketCard = memo(function TiketCard({ tiket, onNavigate, onSelectQr }) {
    const { hasPermission } = useAuth();
    const perangkatLabel = `${tiket.perangkat?.merek || ""} ${tiket.perangkat?.model || ""}`.trim();
    return (
        <div
            onClick={(e) => {
                if (e.target.closest('button, a, input, select, textarea, label, [role="button"]')) return;
                onNavigate(tiket.id);
            }}
            className="p-3.5 active:bg-blue-50/60 transition-colors cursor-pointer mobile-card-row tap-press"
        >
            <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                    <Link
                        to={`/tiket-servis/${tiket.id}`}
                        className="font-mono font-bold text-sm text-slate-800 truncate"
                    >
                        {tiket.nomor_tiket}
                    </Link>
                    <button
                        type="button"
                        onClick={() => onSelectQr(tiket)}
                        className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors shrink-0"
                        title="Lihat & Cetak QR Code Label Unit"
                    >
                        <QrCode className="w-3.5 h-3.5" />
                    </button>
                </div>
                <span className="text-3xs text-slate-500 font-medium whitespace-nowrap shrink-0 flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-slate-400" />
                    {tiket.created_at
                        ? new Date(tiket.created_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })
                        : "-"}
                </span>
            </div>

            <p className="font-semibold text-sm text-slate-900 mt-1 truncate">
                {tiket.perangkat?.customer?.nama || "-"}
            </p>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                <span className="text-3xs text-slate-600 truncate">{perangkatLabel || "-"}</span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap mt-2">
                <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-3xs font-semibold border ${STATUS_LABELS[tiket.status]?.color || "bg-slate-100 text-slate-600 border-slate-200"}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${STATUS_LABELS[tiket.status]?.dotColor || 'bg-current'} shrink-0`} />
                    <span className="truncate">{STATUS_LABELS[tiket.status]?.label || tiket.status}</span>
                </span>
                {tiket.is_garansi_claim && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-3xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                        <ShieldCheck className="w-3 h-3 text-indigo-600" />
                        <span>Garansi</span>
                    </span>
                )}
                {tiket.checklist_qc?.passed_qc && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-3xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        <Award className="w-3 h-3 text-emerald-600" />
                        <span>QC</span>
                    </span>
                )}
                {tiket.is_revisi_acc && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-3xs font-bold bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                        <RotateCcw className="w-3 h-3 text-rose-600" />
                        <span>Revisi</span>
                    </span>
                )}
                {hasPermission("crm.view") && tiket.warranty_status?.status === "aktif" && tiket.warranty_status?.sisaHari <= 7 && tiket.warranty_status?.sisaHari >= 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-3xs font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
                        <Clock className="w-3 h-3 text-amber-700" />
                        <span>H-{tiket.warranty_status.sisaHari}</span>
                    </span>
                )}
            </div>

            <div className="mt-2"><SlaBadge tiket={tiket} /></div>

            <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-slate-100/80">
                {tiket.teknisi?.nama ? (
                    <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-3xs font-bold inline-flex items-center justify-center shrink-0">
                            {tiket.teknisi.nama.charAt(0)}
                        </span>
                        <span className="text-xs font-semibold text-slate-800 truncate">
                            {tiket.teknisi.nama.split("(")[0].trim()}
                        </span>
                    </div>
                ) : (
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-3xs font-medium text-slate-400 bg-slate-50 border border-dashed border-slate-200">
                            Belum Ditugaskan
                        </span>
                        {normalizeSpecialties(tiket.recommended_specialties).map((spec) => (
                            <span key={spec} className={`px-1.5 py-0.5 rounded text-3xs font-semibold border ${getSpecialtyMeta(spec).badgeClass}`}>
                                {spec}
                            </span>
                        ))}
                    </div>
                )}
                <Link
                    to={`/tiket-servis/${tiket.id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-blue-600 bg-blue-50 rounded-lg font-bold text-3xs shrink-0"
                >
                    <span>Detail</span>
                    <ArrowRight className="w-3 h-3" />
                </Link>
            </div>
        </div>
    );
});

export default function TiketServisList() {
    const navigate = useNavigate();
    const { user, hasPermission } = useAuth();
    const canViewAllTickets = hasPermission("tickets.view_all");
    const canIntake = hasPermission("tickets.intake");
    const canAssign = hasPermission("tickets.assign");
    const userSpecialties = normalizeSpecialties(user?.spesialisasi);
    const [searchParams, setSearchParams] = useSearchParams();
    const persistedFilters = useMemo(() => loadPersistedFilters("tiket_servis", {
        filter: "",
        slaFilter: "",
        scopeFilter: "all",
        teknisiFilter: "",
        sortOrder: "desc",
    }), []);
    const [tikets, setTikets] = useState([]);
    const [filter, setFilter] = useState(() => searchParams.get("status") ?? persistedFilters.filter);
    const [slaFilter, setSlaFilter] = useState(persistedFilters.slaFilter); // '' | 'express' | 'overdue' | 'warning'
    const [scopeFilter, setScopeFilter] = useState(() => searchParams.get("scope") ?? persistedFilters.scopeFilter); // 'all' | 'my' | 'specialty'
    const [teknisiFilter, setTeknisiFilter] = useState(persistedFilters.teknisiFilter);
    const [teknisiWorkload, setTeknisiWorkload] = useState([]);
    const [searchTerm, setSearchTerm] = useState(() => searchParams.get("search") || searchParams.get("q") || "");
    const [sortOrder, setSortOrder] = useState(persistedFilters.sortOrder); // 'desc' | 'asc'

    useEffect(() => {
        savePersistedFilters("tiket_servis", { filter, slaFilter, scopeFilter, teknisiFilter, sortOrder });
    }, [filter, slaFilter, scopeFilter, teknisiFilter, sortOrder]);

    useEffect(() => subscribeFilterReset(() => {
        setFilter("");
        setSlaFilter("");
        setScopeFilter("all");
        setTeknisiFilter("");
        setSortOrder("desc");
    }), []);
    const [isFilterOpen, setIsFilterOpen] = useState(false);
    const [loading, setLoading] = useState(true);
    const [selectedQrTiket, setSelectedQrTiket] = useState(null);
    const [isScannerOpen, setIsScannerOpen] = useState(false);

    function handleScanSuccess(decodedText) {
        setIsScannerOpen(false);
        let code = decodedText.trim();
        if (code.includes("/tracking")) {
            try {
                const parsed = new URL(code, window.location.origin);
                const tParam = parsed.searchParams.get("nomor_tiket") || parsed.searchParams.get("tiket");
                if (tParam) code = tParam;
                else if (code.includes("/tracking/")) code = code.split("/tracking/")[1].split("?")[0].split("/")[0];
            } catch (_) {}
        } else if (code.includes("/tiket-servis")) {
            try {
                const parsed = new URL(code, window.location.origin);
                const sParam = parsed.searchParams.get("search") || parsed.searchParams.get("q");
                if (sParam) code = sParam;
                else if (code.includes("/tiket-servis/")) code = code.split("/tiket-servis/")[1].split("?")[0].split("/")[0];
            } catch (_) {}
        }
        setSearchTerm(code);
        setCurrentPage(1);
        fetchTikets(code, 1);
        toast.success(`Berhasil memindai: ${code}`);
    }

    // Standardized Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [totalPages, setTotalPages] = useState(1);

    // Dynamic Counts
    const [unassignedCount, setUnassignedCount] = useState(0);
    const [expiringWarrantyCount, setExpiringWarrantyCount] = useState(0);
    const [expressCount, setExpressCount] = useState(0);
    const [overdueCount, setOverdueCount] = useState(0);

    const [isPending, startTransition] = useTransition();

    const handleNavigate = useCallback((id) => {
        navigate(`/tiket-servis/${id}`);
    }, [navigate]);

    const handleSelectQr = useCallback((t) => {
        setSelectedQrTiket(t);
    }, []);

    // Sync state when URL search params change (e.g. from direct QR link opened in browser)
    useEffect(() => {
        const urlStatus = searchParams.get("status") || "";
        const urlScope = searchParams.get("scope") || "all";
        const urlSearch = searchParams.get("search") || searchParams.get("q") || "";
        setFilter(urlStatus);
        setScopeFilter(urlScope);
        if (urlSearch !== null && urlSearch !== undefined) {
            setSearchTerm(urlSearch);
        }
        setCurrentPage(1);
    }, [searchParams]);

    const fetchTeknisiWorkload = useCallback(() => {
        if (!canAssign) return;
        api.get("/dashboard/teknisi-list")
            .then((res) => setTeknisiWorkload(Array.isArray(res.data) ? res.data : []))
            .catch(() => {});
    }, [canAssign]);

    useEffect(() => {
        fetchTeknisiWorkload();
    }, [fetchTeknisiWorkload]);

    useEffect(() => {
        fetchTikets(searchTerm, currentPage);
    }, [currentPage, itemsPerPage, filter, slaFilter, sortOrder, scopeFilter, teknisiFilter]);

    // Real-Time SSE: Otomatis perbarui antrean tiket saat ada tiket baru atau status berubah
    useRealtimeEvent(["tiket:created", "tiket:updated"], () => {
        if (document.visibilityState === "visible") {
            fetchTikets();
            fetchTeknisiWorkload();
        }
    });

    async function fetchTikets(targetSearch = searchTerm, page = currentPage) {
        setLoading(true);
        try {
            const params = {
                page,
                limit: itemsPerPage,
                sortOrder,
            };

            if (filter) {
                params.status = filter;
            }

            if (slaFilter === "express") {
                params.sla_paket = "express";
            } else if (slaFilter === "overdue") {
                params.sla_urgency = "overdue";
            } else if (slaFilter === "warning") {
                params.sla_urgency = "warning";
            }

            if (targetSearch.trim()) {
                params.search = targetSearch.trim();
            }

            if (!canViewAllTickets && scopeFilter === "my" && user?.id) {
                params.teknisi_id = user.id;
            } else if (!canViewAllTickets && scopeFilter === "specialty" && userSpecialties.length) {
                params.spesialisasi = userSpecialties.join(",");
            } else if (canAssign && teknisiFilter) {
                params.teknisi_id = teknisiFilter;
            }

            const res = await api.get("/tiket-servis", { params });

            if (res.data && res.data.pagination) {
                setTikets(res.data.data);
                setTotalItems(res.data.pagination.total);
                setTotalPages(res.data.pagination.totalPages);
                if (res.data.counts) {
                    setUnassignedCount(res.data.counts.unassigned || 0);
                    setExpiringWarrantyCount(res.data.counts.expiringWarranty || 0);
                    setExpressCount(res.data.counts.express || 0);
                    setOverdueCount(res.data.counts.overdue || 0);
                }
            } else if (Array.isArray(res.data)) {
                // Client-side fallback if server returned raw array
                let filtered = res.data;
                if (!canViewAllTickets && scopeFilter === "my") {
                    filtered = filtered.filter(t => t.teknisi?.id === user?.id);
                } else if (!canViewAllTickets && scopeFilter === "specialty" && userSpecialties.length) {
                    filtered = filtered.filter(t => normalizeSpecialties(t.recommended_specialties).some(s => userSpecialties.includes(s)));
                } else if (canAssign && teknisiFilter) {
                    filtered = filtered.filter(t => Number(t.teknisi?.id) === Number(teknisiFilter));
                }
                if (filter === "garansi_expiring") {
                    filtered = filtered.filter(t => t.warranty_status?.status === "aktif" && t.warranty_status?.sisaHari <= 7 && t.warranty_status?.sisaHari >= 0);
                } else if (filter === "aktif") {
                    filtered = filtered.filter(t => !["selesai", "diambil", "dibatalkan"].includes(t.status));
                } else if (filter) {
                    filtered = filtered.filter(t => t.status === filter);
                }
                if (targetSearch.trim()) {
                    const term = targetSearch.toLowerCase();
                    filtered = filtered.filter(t => 
                        t.nomor_tiket?.toLowerCase().includes(term) ||
                        t.perangkat?.customer?.nama?.toLowerCase().includes(term) ||
                        t.perangkat?.merek?.toLowerCase().includes(term) ||
                        t.perangkat?.model?.toLowerCase().includes(term) ||
                        t.keluhan?.toLowerCase().includes(term) ||
                        t.teknisi?.nama?.toLowerCase().includes(term)
                    );
                }

                setTotalItems(filtered.length);
                setTotalPages(Math.ceil(filtered.length / itemsPerPage) || 1);
                const start = (page - 1) * itemsPerPage;
                setTikets(filtered.slice(start, start + itemsPerPage));

                setUnassignedCount(res.data.filter(t => t.status === "diterima" && !t.teknisi).length);
                setExpiringWarrantyCount(res.data.filter(t => t.warranty_status?.status === "aktif" && t.warranty_status?.sisaHari <= 7 && t.warranty_status?.sisaHari >= 0).length);
            }
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    }

    function handleSearchSubmit(e) {
        e.preventDefault();
        setCurrentPage(1);
        fetchTikets(searchTerm, 1);
    }

    function handleClearSearch() {
        setSearchTerm("");
        setCurrentPage(1);
        fetchTikets("", 1);
    }

    function handleResetAllFilters() {
        setSearchTerm("");
        setFilter("");
        setSlaFilter("");
        setTeknisiFilter("");
        setScopeFilter("all");
        setSortOrder("desc");
        setCurrentPage(1);
    }

    const activeFilterCount =
        (filter ? 1 : 0) +
        (slaFilter ? 1 : 0) +
        (teknisiFilter ? 1 : 0) +
        (scopeFilter !== "all" ? 1 : 0);
    const hasActiveFilters = Boolean(activeFilterCount > 0 || searchTerm);
    const selectedTeknisiObj = teknisiFilter
        ? teknisiWorkload.find((t) => String(t.id) === String(teknisiFilter))
        : null;
    const activeFilterLabelMap = {
        aktif: "Tiket Aktif",
        garansi_expiring: "Garansi H-3 CRM",
        klaim_garansi: "Klaim Garansi"
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Tiket Servis</h1>
                    <p className="text-xs sm:text-sm text-slate-500 mt-1">Kelola tiket perbaikan perangkat pelanggan</p>
                </div>
                {canIntake && (
                    <div className="flex items-center gap-2.5 shrink-0">
                        <Link
                            to="/tiket-servis/tambah"
                            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-colors shadow-sm shrink-0 whitespace-nowrap w-fit max-w-max"
                        >
                            <Plus className="w-4 h-4 shrink-0" />
                            <span className="whitespace-nowrap">Buat Tiket</span>
                        </Link>
                    </div>
                )}
            </div>

            {/* Compact Single-Row Toolbar + Floating Filter Popover */}
            <div className="bg-white rounded-2xl shadow-2xs border border-slate-200/90 p-3 sm:p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                    <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                        <input
                            type="text"
                            placeholder="Cari nomor tiket, customer, perangkat, keluhan, teknisi..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Escape") {
                                    handleClearSearch();
                                }
                            }}
                            className="w-full h-10 pl-10 pr-9 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:bg-white outline-none transition-all text-xs sm:text-sm"
                        />
                        {searchTerm && (
                            <button
                                type="button"
                                onClick={handleClearSearch}
                                className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded-md transition-colors cursor-pointer"
                                title="Hapus pencarian"
                                aria-label="Hapus pencarian"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </form>

                    <div className="flex items-center gap-2 shrink-0 justify-end">
                        <button
                            type="button"
                            onClick={() => setIsScannerOpen(true)}
                            className="h-10 inline-flex items-center justify-center gap-1.5 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-semibold transition-all shadow-2xs shrink-0 cursor-pointer whitespace-nowrap"
                            title="Pindai QR Fisik Tiket dengan Kamera"
                        >
                            <Camera className="w-4 h-4 shrink-0" />
                            <span>Scan QR</span>
                        </button>

                        <FilterPopover
                            isOpen={isFilterOpen}
                            onToggle={() => setIsFilterOpen((v) => !v)}
                            onClose={() => setIsFilterOpen(false)}
                            activeCount={activeFilterCount}
                            onReset={handleResetAllFilters}
                            title="Filter Tiket Servis"
                            subtitle="Saring berdasarkan status, antrean prioritas, atau teknisi"
                            panelClassName="sm:w-[680px]"
                        >
                            {/* Row 1: Workflow Status */}
                            <div className="space-y-2">
                                <div className="flex items-center gap-1.5 text-2xs font-bold text-slate-500 uppercase tracking-wider select-none">
                                    <Ticket className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span>Status Tiket</span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFilter("");
                                            setCurrentPage(1);
                                        }}
                                        className={`h-8 inline-flex items-center px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            !filter
                                                ? "bg-blue-600 text-white shadow-xs"
                                                : "bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200"
                                        }`}
                                    >
                                        Semua Status
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFilter("aktif");
                                            setCurrentPage(1);
                                        }}
                                        className={`h-8 inline-flex items-center px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            filter === "aktif"
                                                ? "bg-amber-600 text-white shadow-xs"
                                                : "bg-white text-amber-700 hover:bg-amber-50 border border-amber-200"
                                        }`}
                                    >
                                        Tiket Aktif
                                    </button>
                                    {Object.entries(STATUS_LABELS).map(([key, val]) => {
                                        const showBadge = key === "diterima" && unassignedCount > 0 && !canViewAllTickets;
                                        const isActive = filter === key;
                                        return (
                                            <button
                                                key={key}
                                                type="button"
                                                onClick={() => {
                                                    setFilter(key);
                                                    setCurrentPage(1);
                                                }}
                                                className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                                    isActive
                                                        ? "bg-blue-600 text-white shadow-xs"
                                                        : "bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200"
                                                }`}
                                            >
                                                <span>{val.label}</span>
                                                {showBadge && (
                                                    <span className={`text-2xs px-1.5 py-0.5 rounded-full font-bold tabular-nums leading-none ${
                                                        isActive ? "bg-white/25 text-white" : "bg-red-100 text-red-600"
                                                    }`}>
                                                        {unassignedCount}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Row 2: Priority Queues & Technician Scope */}
                            <div className="pt-3 border-t border-slate-200/70 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 text-2xs font-bold text-slate-500 uppercase tracking-wider select-none">
                                        <Zap className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                        <span>Antrean & Prioritas</span>
                                    </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSlaFilter(slaFilter === "express" ? "" : "express");
                                            setCurrentPage(1);
                                        }}
                                        className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            slaFilter === "express"
                                                ? "bg-amber-500 text-white shadow-xs"
                                                : "bg-white text-amber-800 hover:bg-amber-50 border border-amber-300"
                                        }`}
                                    >
                                        <Zap className={`w-3.5 h-3.5 shrink-0 ${slaFilter === "express" ? "text-white fill-white" : "text-amber-500 fill-amber-500"}`} />
                                        <span>Express Queue</span>
                                        <span className={`text-2xs px-1.5 py-0.5 rounded-md font-bold tabular-nums leading-none ${
                                            slaFilter === "express" ? "bg-amber-600 text-white" : "bg-amber-100 text-amber-800"
                                        }`}>
                                            {expressCount}
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSlaFilter(slaFilter === "overdue" ? "" : "overdue");
                                            setCurrentPage(1);
                                        }}
                                        className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            slaFilter === "overdue"
                                                ? "bg-rose-600 text-white shadow-xs"
                                                : "bg-white text-rose-700 hover:bg-rose-50 border border-rose-200"
                                        }`}
                                    >
                                        <ShieldAlert className={`w-3.5 h-3.5 shrink-0 ${slaFilter === "overdue" ? "text-white" : "text-rose-500"}`} />
                                        <span>Overdue SLA</span>
                                        <span className={`text-2xs px-1.5 py-0.5 rounded-md font-bold tabular-nums leading-none ${
                                            slaFilter === "overdue" ? "bg-rose-700 text-white" : "bg-rose-100 text-rose-700"
                                        }`}>
                                            {overdueCount}
                                        </span>
                                    </button>

                                    {hasPermission("crm.view") && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setFilter(filter === "garansi_expiring" ? "" : "garansi_expiring");
                                                setSlaFilter("");
                                                setCurrentPage(1);
                                            }}
                                            className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                                filter === "garansi_expiring"
                                                    ? "bg-amber-600 text-white shadow-xs"
                                                    : "bg-white text-amber-800 hover:bg-amber-50 border border-amber-200"
                                            }`}
                                        >
                                            <Clock className={`w-3.5 h-3.5 shrink-0 ${filter === "garansi_expiring" ? "text-white" : "text-amber-600"}`} />
                                            <span>Garansi H-3 CRM</span>
                                            <span className={`text-2xs px-1.5 py-0.5 rounded-md font-bold tabular-nums leading-none ${
                                                filter === "garansi_expiring" ? "bg-amber-700 text-white" : "bg-amber-100 text-amber-800"
                                            }`}>
                                                {expiringWarrantyCount}
                                            </span>
                                        </button>
                                    )}

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFilter(filter === "klaim_garansi" ? "" : "klaim_garansi");
                                            setSlaFilter("");
                                            setCurrentPage(1);
                                        }}
                                        className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            filter === "klaim_garansi"
                                                ? "bg-indigo-600 text-white shadow-xs"
                                                : "bg-white text-indigo-700 hover:bg-indigo-50 border border-indigo-200"
                                        }`}
                                    >
                                        <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${filter === "klaim_garansi" ? "text-white" : "text-indigo-600"}`} />
                                        <span>Klaim Garansi</span>
                                    </button>
                                </div>

                                {!canViewAllTickets && (
                                    <div className="pt-2 flex flex-wrap items-center gap-1.5">
                                        {[
                                            { id: "all", label: "Semua Tiket" },
                                            { id: "my", label: "Tiket Saya" },
                                            ...(userSpecialties.length > 0
                                                ? [{ id: "specialty", label: `Sesuai Keahlian (${userSpecialties.join("/")})` }]
                                                : [])
                                        ].map((opt) => (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => {
                                                    setScopeFilter(opt.id);
                                                    setCurrentPage(1);
                                                }}
                                                className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                                                    scopeFilter === opt.id
                                                        ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                                                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Row 3: Technician Workload Filter */}
                            {canAssign && teknisiWorkload.length > 0 && (
                                <div className="pt-3 border-t border-slate-200/70 space-y-2">
                                    <div className="flex items-center gap-1.5 text-2xs font-bold text-slate-500 uppercase tracking-wider select-none">
                                        <Wrench className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                        <span>Teknisi & Beban Kerja</span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {teknisiWorkload.map((t) => {
                                            const active = String(teknisiFilter) === String(t.id);
                                            const specs = normalizeSpecialties(t.spesialisasi);
                                            const count = Number(t.active_tickets_count || 0);
                                            return (
                                                <button
                                                    key={t.id}
                                                    type="button"
                                                    onClick={() => {
                                                        setTeknisiFilter(active ? "" : String(t.id));
                                                        setCurrentPage(1);
                                                    }}
                                                    className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs transition-all shrink-0 cursor-pointer ${
                                                        active
                                                            ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                                                            : "bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:bg-blue-50/40"
                                                    }`}
                                                    title={`Filter tiket milik ${t.nama}`}
                                                >
                                                    <span className="font-semibold truncate max-w-[130px]">{t.nama.split("(")[0].trim()}</span>
                                                    {specs.length > 0 && (
                                                        <span className={`text-2xs px-1.5 py-0.5 rounded font-medium leading-none ${
                                                            active ? "bg-blue-500 text-white" : "bg-slate-100 text-slate-600"
                                                        }`}>
                                                            {specs.join("/")}
                                                        </span>
                                                    )}
                                                    <span className={`text-2xs px-1.5 py-0.5 rounded-md font-bold tabular-nums leading-none ${
                                                        active
                                                            ? "bg-white/20 text-white"
                                                            : count >= 5
                                                            ? "bg-rose-100 text-rose-700"
                                                            : count === 0
                                                            ? "bg-emerald-100 text-emerald-700"
                                                            : "bg-blue-50 text-blue-700"
                                                    }`}>
                                                        {count} aktif
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </FilterPopover>

                        <button
                            type="button"
                            onClick={() => {
                                setSortOrder(prev => prev === "desc" ? "asc" : "desc");
                                setCurrentPage(1);
                            }}
                            className="h-10 inline-flex items-center justify-center gap-1.5 px-3 bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            title="Urutkan Waktu Pendaftaran"
                        >
                            <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span className="hidden xs:inline">{sortOrder === "desc" ? "Terbaru" : "Terlama"}</span>
                        </button>
                    </div>
                </div>

                {/* Compact Active Filter Chips (only shown when filters are applied) */}
                {activeFilterCount > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 text-xs">
                        <span className="text-2xs font-semibold text-slate-400 uppercase tracking-wider mr-1">Aktif:</span>
                        {filter && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-2xs">
                                <span>Status: {STATUS_LABELS[filter]?.label || activeFilterLabelMap[filter] || filter}</span>
                                <button type="button" onClick={() => { setFilter(""); setCurrentPage(1); }} className="hover:text-blue-900 cursor-pointer" aria-label="Hapus filter status">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        {slaFilter && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-2xs">
                                <span>Antrean: {slaFilter === "express" ? "Express Queue" : "Overdue SLA"}</span>
                                <button type="button" onClick={() => { setSlaFilter(""); setCurrentPage(1); }} className="hover:text-amber-950 cursor-pointer" aria-label="Hapus filter antrean">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        {selectedTeknisiObj && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-2xs">
                                <span>Teknisi: {selectedTeknisiObj.nama.split("(")[0].trim()}</span>
                                <button type="button" onClick={() => { setTeknisiFilter(""); setCurrentPage(1); }} className="hover:text-slate-900 cursor-pointer" aria-label="Hapus filter teknisi">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        {scopeFilter !== "all" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold text-2xs">
                                <span>Cakupan: {scopeFilter === "my" ? "Tiket Saya" : "Sesuai Keahlian"}</span>
                                <button type="button" onClick={() => { setScopeFilter("all"); setCurrentPage(1); }} className="hover:text-indigo-900 cursor-pointer" aria-label="Hapus filter cakupan">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={handleResetAllFilters}
                            className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-lg text-2xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset semua</span>
                        </button>
                    </div>
                )}
            </div>

            {/* Standardized Contained Table with Pagination */}
            <TableContainer
                footer={
                    <Pagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalItems={totalItems}
                        pageSize={itemsPerPage}
                        onPageChange={(p) => setCurrentPage(p)}
                        onPageSizeChange={(size) => {
                            setItemsPerPage(size);
                            setCurrentPage(1);
                        }}
                        unitLabel="tiket"
                        disabled={loading}
                    />
                }
            >
                {loading ? (
                    <TableLoadingState message="Memuat daftar tiket servis..." />
                ) : tikets.length === 0 ? (
                    <TableEmptyState
                        icon={Ticket}
                        title="Tidak Ada Tiket Servis"
                        description={
                            hasActiveFilters
                                ? "Tidak ada tiket yang cocok dengan filter atau kata kunci pencarian Anda." 
                                : "Belum ada tiket servis yang dibuat di bengkel."
                        }
                        actionLabel={hasActiveFilters ? "Reset Filter" : (canIntake ? "Buat Tiket Baru" : undefined)}
                        onAction={hasActiveFilters ? handleResetAllFilters : (canIntake ? () => navigate("/tiket-servis/tambah") : undefined)}
                    />
                ) : (
                    <>
                    {/* Mobile Card View (< sm) */}
                    <div className="lg:hidden divide-y divide-slate-100">
                        {tikets.map((t) => (
                            <TiketCard
                                key={t.id}
                                tiket={t}
                                onNavigate={handleNavigate}
                                onSelectQr={handleSelectQr}
                            />
                        ))}
                    </div>

                    {/* Desktop Table View (>= sm) */}
                    <table className="hidden lg:table w-full text-sm text-left whitespace-nowrap">
                        <thead className="table-header">
                            <tr>
                                <th className="px-6 py-3.5">No Tiket</th>
                                <th className="px-6 py-3.5">Tgl Masuk</th>
                                <th className="px-6 py-3.5">Customer</th>
                                <th className="px-6 py-3.5">Perangkat</th>
                                <th className="px-6 py-3.5 min-w-[210px]">Target & SLA</th>
                                <th className="px-6 py-3.5 min-w-[200px]">Teknisi</th>
                                <th className="px-6 py-3.5 min-w-[230px]">Status & QC</th>
                                <th className="px-6 py-3.5 text-right w-24">Aksi</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {tikets.map((t) => (
                                <TiketRow
                                    key={t.id}
                                    tiket={t}
                                    onNavigate={handleNavigate}
                                    onSelectQr={handleSelectQr}
                                />
                            ))}
                        </tbody>
                    </table>
                    </>
                )}
            </TableContainer>

            {/* QR Code Label Modal - Lazy mounted only when requested */}
            {selectedQrTiket && (
                <TicketQrModal 
                    isOpen={!!selectedQrTiket} 
                    onClose={() => setSelectedQrTiket(null)} 
                    tiket={selectedQrTiket} 
                />
            )}

            {/* In-Browser Camera QR Scanner Modal */}
            <CameraScannerModal
                isOpen={isScannerOpen}
                onClose={() => setIsScannerOpen(false)}
                onScan={handleScanSuccess}
                title="Pindai QR Tiket Servis"
                subtitle="Arahkan kamera ke QR Code nota servis atau stiker fisik unit"
            />
        </div>
    );
}
