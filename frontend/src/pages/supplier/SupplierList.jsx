import { useState, useEffect, useMemo, useDeferredValue } from "react";
import { Link } from "react-router-dom";
import {
    Building2,
    Plus,
    Search,
    Phone,
    Mail,
    MapPin,
    ShieldCheck,
    Edit3,
    Trash2,
    Package,
    RotateCcw,
    ExternalLink,
    MessageCircle,
    User,
    ArrowUpDown,
    X,
} from "lucide-react";
import api from "../../services/api";
import { useAuth } from "../../hooks/useAuth";
import toast from "react-hot-toast";
import SupplierModal from "./SupplierModal";
import ConfirmModal from "../../components/ConfirmModal";
import TableContainer from "../../components/common/TableContainer";
import Pagination from "../../components/common/Pagination";
import TableEmptyState from "../../components/common/TableEmptyState";
import TableLoadingState from "../../components/common/TableLoadingState";
import FilterPopover from "../../components/FilterPopover";
import { normalizeExternalUrl, formatExternalHost } from "../../utils/urlUtils";
import { loadPersistedFilters, savePersistedFilters, subscribeFilterReset } from "../../utils/filterPersistence";

const CATEGORY_OPTIONS = [
    { value: "all", label: "Semua Kategori" },
    { value: "Distributor Resmi", label: "Distributor Resmi" },
    { value: "Distributor Paralel", label: "Distributor Paralel" },
    { value: "Toko Online / Marketplace", label: "Toko Online / Marketplace" },
    { value: "Supplier Komponen", label: "Supplier Komponen" },
];

const CONTACT_OPTIONS = [
    { value: "all", label: "Semua" },
    { value: "has_contact", label: "Ada Kontak / Link" },
    { value: "no_contact", label: "Belum Ada Kontak" },
];

function getCategoryBadgeClass(kategori) {
    if (kategori === "Distributor Resmi") return "bg-blue-50 text-blue-700 border-blue-200";
    if (kategori === "Toko Online / Marketplace") return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (kategori && kategori.startsWith("Distributor Paralel")) return "bg-amber-50 text-amber-800 border-amber-200";
    return "bg-slate-100 text-slate-700 border-slate-200";
}

function formatWaPhone(telepon) {
    let clean = (telepon || "").replace(/\D/g, "");
    if (!clean) return "";
    if (clean.startsWith("0")) clean = "62" + clean.slice(1);
    else if (clean.startsWith("8")) clean = "62" + clean;
    return clean;
}

export default function SupplierList() {
    const { hasPermission } = useAuth();
    const isAdmin = hasPermission("suppliers.manage");

    const persistedFilters = useMemo(() => loadPersistedFilters("supplier", {
        kategoriFilter: "all",
        contactFilter: "all",
        sortBy: "parts_desc",
        pageSize: 20,
    }), []);

    const [suppliers, setSuppliers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState("");
    const [kategoriFilter, setKategoriFilter] = useState(persistedFilters.kategoriFilter);
    const [contactFilter, setContactFilter] = useState(persistedFilters.contactFilter);
    const [sortBy, setSortBy] = useState(persistedFilters.sortBy);
    const [isFilterOpen, setIsFilterOpen] = useState(false);

    // Pagination
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(persistedFilters.pageSize);

    // Modals
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedSupplier, setSelectedSupplier] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);

    const deferredSearch = useDeferredValue(searchQuery);

    useEffect(() => {
        savePersistedFilters("supplier", { kategoriFilter, contactFilter, sortBy, pageSize });
    }, [kategoriFilter, contactFilter, sortBy, pageSize]);

    useEffect(() => subscribeFilterReset(() => {
        setKategoriFilter("all");
        setContactFilter("all");
        setSortBy("parts_desc");
        setPageSize(20);
    }), []);

    useEffect(() => {
        setCurrentPage(1);
    }, [deferredSearch, kategoriFilter, contactFilter, sortBy, pageSize]);

    const fetchSuppliers = async () => {
        try {
            setLoading(true);
            const res = await api.get("/supplier");
            setSuppliers(res.data?.data || []);
        } catch (err) {
            console.error("Gagal memuat supplier:", err);
            toast.error("Gagal memuat data distributor/supplier");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchSuppliers();
    }, []);

    const handleDelete = async () => {
        if (!deleteTarget) return;
        try {
            const res = await api.delete(`/supplier/${deleteTarget.id}`);
            toast.success(res.data?.message || "Distributor berhasil dihapus");
            setDeleteTarget(null);
            fetchSuppliers();
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal menghapus distributor");
        }
    };

    const activePopoverCount =
        (kategoriFilter !== "all" ? 1 : 0) +
        (contactFilter !== "all" ? 1 : 0);

    const hasActiveFilters = Boolean(deferredSearch.trim() || activePopoverCount > 0);

    function resetAllFilters() {
        setKategoriFilter("all");
        setContactFilter("all");
    }

    const processedSuppliers = useMemo(() => {
        const q = (deferredSearch || "").trim().toLowerCase();
        const filtered = suppliers.filter((s) => {
            const matchSearch =
                !q ||
                (s.nama || "").toLowerCase().includes(q) ||
                (s.kontak_person || "").toLowerCase().includes(q) ||
                (s.telepon || "").toLowerCase().includes(q) ||
                (s.email || "").toLowerCase().includes(q) ||
                (s.alamat || "").toLowerCase().includes(q) ||
                (s.link_toko || "").toLowerCase().includes(q);

            const matchKat =
                kategoriFilter === "all" ||
                (s.kategori || "").toLowerCase().includes(kategoriFilter.toLowerCase());

            const hasContact = Boolean(s.telepon || s.kontak_person || s.email || s.link_toko);
            const matchContact =
                contactFilter === "all" ||
                (contactFilter === "has_contact" ? hasContact : !hasContact);

            return matchSearch && matchKat && matchContact;
        });

        return filtered.sort((a, b) => {
            const aParts = a._count?.spareparts || 0;
            const bParts = b._count?.spareparts || 0;
            const aRma = a._count?.supplier_rma || 0;
            const bRma = b._count?.supplier_rma || 0;
            switch (sortBy) {
                case "parts_desc":
                    return bParts - aParts || (a.nama || "").localeCompare(b.nama || "");
                case "nama_asc":
                    return (a.nama || "").localeCompare(b.nama || "");
                case "nama_desc":
                    return (b.nama || "").localeCompare(a.nama || "");
                case "rma_desc":
                    return bRma - aRma || bParts - aParts;
                default:
                    return 0;
            }
        });
    }, [suppliers, deferredSearch, kategoriFilter, contactFilter, sortBy]);

    const totalPages = Math.ceil(processedSuppliers.length / pageSize) || 1;
    const startIndex = (currentPage - 1) * pageSize;
    const paginatedSuppliers = processedSuppliers.slice(startIndex, startIndex + pageSize);

    // Quick Metrics (reflect active filters)
    const { totalSuppliers, resmiCount, totalSparepartsLinked, totalRmaLinked } = useMemo(() => {
        let resmi = 0;
        let parts = 0;
        let rma = 0;
        for (const s of processedSuppliers) {
            if (s.kategori === "Distributor Resmi") resmi++;
            parts += s._count?.spareparts || 0;
            rma += s._count?.supplier_rma || 0;
        }
        return {
            totalSuppliers: processedSuppliers.length,
            resmiCount: resmi,
            totalSparepartsLinked: parts,
            totalRmaLinked: rma,
        };
    }, [processedSuppliers]);

    return (
        <div className="w-full space-y-5 pb-12">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shadow-2xs shrink-0">
                        <Building2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
                                Direktori Supplier & Distributor
                            </h1>
                            <span className="px-2.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold rounded-full whitespace-nowrap shrink-0 tabular-nums">
                                {suppliers.length.toLocaleString("id-ID")} Mitra
                            </span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">
                            Pusat data distributor resmi, kontak meja klaim RMA, alamat service center & toko online
                        </p>
                    </div>
                </div>

                {isAdmin && (
                    <button
                        type="button"
                        onClick={() => {
                            setSelectedSupplier(null);
                            setIsModalOpen(true);
                        }}
                        className="h-9 px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto shrink-0 whitespace-nowrap"
                    >
                        <Plus className="w-4 h-4 shrink-0" />
                        <span>Tambah Distributor</span>
                    </button>
                )}
            </div>

            {/* Uniform Quick Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs min-w-0">
                    <div className="text-2xs font-semibold uppercase tracking-wider text-slate-500 truncate">Total Mitra</div>
                    <div className="text-base xs:text-lg sm:text-xl font-bold text-slate-900 tabular-nums mt-1 truncate">
                        {totalSuppliers.toLocaleString("id-ID")}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {hasActiveFilters ? "Sesuai filter aktif" : "Terdaftar aktif di sistem"}
                    </div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs min-w-0">
                    <div className="text-2xs font-semibold uppercase tracking-wider text-blue-600 truncate">Distributor Resmi</div>
                    <div className="text-base xs:text-lg sm:text-xl font-bold text-blue-700 tabular-nums mt-1 truncate">
                        {resmiCount.toLocaleString("id-ID")}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">ATP / Distributor utama</div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs min-w-0">
                    <div className="text-2xs font-semibold uppercase tracking-wider text-emerald-600 truncate">Katalog Terhubung</div>
                    <div className="text-base xs:text-lg sm:text-xl font-bold text-emerald-700 tabular-nums mt-1 truncate">
                        {totalSparepartsLinked.toLocaleString("id-ID")}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">SKU sparepart terafiliasi</div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs min-w-0">
                    <div className="text-2xs font-semibold uppercase tracking-wider text-amber-600 truncate">Riwayat Klaim RMA</div>
                    <div className="text-base xs:text-lg sm:text-xl font-bold text-amber-700 tabular-nums mt-1 truncate">
                        {totalRmaLinked.toLocaleString("id-ID")}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">Total retur garansi dicatat</div>
                </div>
            </div>

            {/* Compact Single-Row Toolbar + Floating Filter Popover */}
            <div className="bg-white rounded-2xl shadow-2xs border border-slate-200/90 p-3 sm:p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                    <div className="relative flex-1 min-w-0">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            placeholder="Cari nama supplier, kontak PIC, telepon, email, atau link toko..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Escape") setSearchQuery("");
                            }}
                            className="w-full h-10 pl-10 pr-9 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery("")}
                                className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded-md cursor-pointer"
                                title="Hapus pencarian (Esc)"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 justify-end">
                        <FilterPopover
                            isOpen={isFilterOpen}
                            onToggle={() => setIsFilterOpen((v) => !v)}
                            onClose={() => setIsFilterOpen(false)}
                            activeCount={activePopoverCount}
                            onReset={resetAllFilters}
                            title="Filter Supplier"
                            subtitle="Saring direktori berdasarkan kategori mitra dan kelengkapan kontak"
                            panelClassName="sm:w-[460px]"
                        >
                            <div className="space-y-2">
                                <span className="text-2xs font-bold text-slate-500 uppercase tracking-wider block">
                                    Kategori Mitra
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                    {CATEGORY_OPTIONS.map((opt) => (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            onClick={() => setKategoriFilter(opt.value)}
                                            className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                                kategoriFilter === opt.value
                                                    ? "bg-blue-600 text-white shadow-xs"
                                                    : "bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100"
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="pt-3 border-t border-slate-200/70 space-y-2">
                                <span className="text-2xs font-bold text-slate-500 uppercase tracking-wider block">
                                    Kelengkapan Data Kontak
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                    {CONTACT_OPTIONS.map((opt) => (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            onClick={() => setContactFilter(opt.value)}
                                            className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                                contactFilter === opt.value
                                                    ? "bg-blue-600 text-white shadow-xs"
                                                    : "bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100"
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </FilterPopover>

                        {/* Sort */}
                        <div className="relative shrink-0">
                            <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
                                <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                            </div>
                            <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                className="h-10 pl-8 pr-7 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none appearance-none transition-colors cursor-pointer"
                            >
                                <option value="parts_desc">Part Terbanyak</option>
                                <option value="nama_asc">Nama (A–Z)</option>
                                <option value="nama_desc">Nama (Z–A)</option>
                                <option value="rma_desc">RMA Terbanyak</option>
                            </select>
                        </div>
                    </div>
                </div>

                {/* Active Filter Chips */}
                {activePopoverCount > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 text-xs">
                        <span className="text-2xs font-semibold text-slate-400 uppercase tracking-wider mr-1">Aktif:</span>
                        {kategoriFilter !== "all" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-2xs">
                                <span>Kategori: {kategoriFilter}</span>
                                <button type="button" onClick={() => setKategoriFilter("all")} className="hover:text-blue-950 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        {contactFilter !== "all" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold text-2xs">
                                <span>{CONTACT_OPTIONS.find((o) => o.value === contactFilter)?.label}</span>
                                <button type="button" onClick={() => setContactFilter("all")} className="hover:text-emerald-950 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={resetAllFilters}
                            className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded-lg text-2xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset semua</span>
                        </button>
                    </div>
                )}
            </div>

            {/* Paginated Table (Desktop >= lg) & Compact Cards (Mobile < lg) */}
            <TableContainer
                footer={
                    <Pagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalItems={processedSuppliers.length}
                        pageSize={pageSize}
                        onPageChange={(p) => setCurrentPage(p)}
                        onPageSizeChange={(size) => {
                            setPageSize(size);
                            setCurrentPage(1);
                        }}
                        unitLabel="supplier"
                        disabled={loading}
                    />
                }
            >
                {loading ? (
                    <TableLoadingState message="Memuat direktori distributor..." />
                ) : suppliers.length === 0 ? (
                    <TableEmptyState
                        icon={Building2}
                        title="Belum ada data distributor"
                        description="Tambahkan mitra distributor resmi atau toko supplier suku cadang untuk memudahkan pelacakan klaim garansi RMA."
                        actionLabel={isAdmin ? "Tambah Distributor Sekarang" : undefined}
                        onAction={isAdmin ? () => {
                            setSelectedSupplier(null);
                            setIsModalOpen(true);
                        } : undefined}
                    />
                ) : (
                    <>
                        {/* Mobile Card List (< lg) */}
                        <div className="lg:hidden divide-y divide-slate-100">
                            {paginatedSuppliers.length === 0 ? (
                                <div className="px-4 py-12 text-center text-slate-500 text-xs">
                                    Tidak ada supplier yang cocok dengan pencarian atau filter.
                                </div>
                            ) : (
                                paginatedSuppliers.map((sup, i) => {
                                    const waPhone = formatWaPhone(sup.telepon);
                                    const safeStoreUrl = normalizeExternalUrl(sup.link_toko);
                                    return (
                                        <div key={sup.id} className="p-3.5 space-y-2 hover:bg-slate-50/70 transition-colors">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="text-2xs font-mono text-slate-400 shrink-0">#{startIndex + i + 1}</span>
                                                        <h3 className="text-sm font-bold text-slate-900 truncate">{sup.nama}</h3>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                                        <span className={`px-2 py-0.5 rounded-md text-2xs font-semibold border ${getCategoryBadgeClass(sup.kategori)}`}>
                                                            {sup.kategori || "Distributor"}
                                                        </span>
                                                        <span className="inline-flex items-center gap-1 text-2xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md font-medium tabular-nums">
                                                            <Package className="w-3 h-3 text-slate-400" />
                                                            {sup._count?.spareparts || 0} part
                                                        </span>
                                                        {(sup._count?.supplier_rma || 0) > 0 && (
                                                            <span className="inline-flex items-center gap-1 text-2xs text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md font-semibold tabular-nums">
                                                                <RotateCcw className="w-3 h-3" />
                                                                {sup._count.supplier_rma} RMA
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                {isAdmin && (
                                                    <div className="flex items-center gap-1 shrink-0">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setSelectedSupplier(sup);
                                                                setIsModalOpen(true);
                                                            }}
                                                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                                                            title="Edit"
                                                        >
                                                            <Edit3 className="w-4 h-4" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setDeleteTarget(sup)}
                                                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                                            title="Hapus"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                )}
                                            </div>

                                            {(sup.kontak_person || sup.telepon || safeStoreUrl || sup.alamat) && (
                                                <div className="space-y-1 text-xs text-slate-600 pt-1">
                                                    {sup.kontak_person && (
                                                        <div className="flex items-center gap-1.5">
                                                            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                            <span className="truncate">{sup.kontak_person}</span>
                                                        </div>
                                                    )}
                                                    {sup.telepon && (
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="inline-flex items-center gap-1.5 font-mono truncate">
                                                                <Phone className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                                                {sup.telepon}
                                                            </span>
                                                            {waPhone && (
                                                                <a
                                                                    href={`https://wa.me/${waPhone}`}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="px-2 py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-md text-2xs font-bold inline-flex items-center gap-1 shrink-0"
                                                                >
                                                                    <MessageCircle className="w-3 h-3" />
                                                                    <span>WA</span>
                                                                </a>
                                                            )}
                                                        </div>
                                                    )}
                                                    {safeStoreUrl && (
                                                        <a
                                                            href={safeStoreUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 hover:underline font-medium text-xs max-w-full"
                                                        >
                                                            <span className="truncate">{formatExternalHost(safeStoreUrl)}</span>
                                                            <ExternalLink className="w-3 h-3 shrink-0" />
                                                        </a>
                                                    )}
                                                    {sup.alamat && (
                                                        <div className="flex items-start gap-1.5 text-2xs text-slate-500">
                                                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                                                            <span className="line-clamp-2">{sup.alamat}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Desktop Table View (>= lg) */}
                        <table className="hidden lg:table w-full text-sm text-left">
                            <thead className="table-header">
                                <tr>
                                    <th className="px-5 py-3.5 font-semibold w-14">No</th>
                                    <th className="px-5 py-3.5 font-semibold">Nama Supplier & Kategori</th>
                                    <th className="px-5 py-3.5 font-semibold">Kontak, PIC & Toko Online</th>
                                    <th className="px-5 py-3.5 font-semibold text-right w-32">Katalog Part</th>
                                    <th className="px-5 py-3.5 font-semibold text-right w-28">Klaim RMA</th>
                                    {isAdmin && <th className="px-5 py-3.5 font-semibold text-right w-28">Aksi</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {paginatedSuppliers.length === 0 ? (
                                    <tr>
                                        <td colSpan={isAdmin ? 6 : 5} className="px-6 py-12 text-center text-slate-500">
                                            Tidak ada supplier yang cocok dengan pencarian atau filter.
                                        </td>
                                    </tr>
                                ) : (
                                    paginatedSuppliers.map((sup, i) => {
                                        const waPhone = formatWaPhone(sup.telepon);
                                        const safeStoreUrl = normalizeExternalUrl(sup.link_toko);
                                        return (
                                            <tr key={sup.id} className="hover:bg-blue-50/40 transition-colors group">
                                                <td className="px-5 py-3.5 text-slate-400 font-mono text-xs align-top">
                                                    {startIndex + i + 1}
                                                </td>
                                                <td className="px-5 py-3.5 align-top">
                                                    <div className="font-semibold text-slate-900 group-hover:text-blue-600 transition-colors">
                                                        {sup.nama}
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                                        <span className={`px-2 py-0.5 rounded-md text-2xs font-semibold border ${getCategoryBadgeClass(sup.kategori)}`}>
                                                            {sup.kategori || "Distributor"}
                                                        </span>
                                                        {sup.kebijakan_klaim && (
                                                            <span
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-2xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                                                                title={sup.kebijakan_klaim}
                                                            >
                                                                <ShieldCheck className="w-3 h-3 shrink-0" />
                                                                <span>Ada Kebijakan RMA</span>
                                                            </span>
                                                        )}
                                                    </div>
                                                    {sup.alamat && (
                                                        <p className="text-2xs text-slate-500 mt-1 flex items-center gap-1 max-w-md truncate" title={sup.alamat}>
                                                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                                            <span className="truncate">{sup.alamat}</span>
                                                        </p>
                                                    )}
                                                </td>
                                                <td className="px-5 py-3.5 align-top text-xs">
                                                    {sup.kontak_person || sup.telepon || sup.email || safeStoreUrl ? (
                                                        <div className="space-y-1">
                                                            {sup.kontak_person && (
                                                                <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                                                                    <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                                    <span>{sup.kontak_person}</span>
                                                                </div>
                                                            )}
                                                            {sup.telepon && (
                                                                <div className="flex items-center gap-2">
                                                                    <span className="inline-flex items-center gap-1.5 font-mono text-slate-700">
                                                                        <Phone className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                                                        {sup.telepon}
                                                                    </span>
                                                                    {waPhone && (
                                                                        <a
                                                                            href={`https://wa.me/${waPhone}`}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            className="px-2 py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-md text-2xs font-bold inline-flex items-center gap-1 transition-colors"
                                                                        >
                                                                            <MessageCircle className="w-3 h-3" />
                                                                            <span>WA</span>
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            )}
                                                            {sup.email && (
                                                                <div className="flex items-center gap-1.5 text-slate-500">
                                                                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                                    <span className="truncate max-w-[220px]">{sup.email}</span>
                                                                </div>
                                                            )}
                                                            {safeStoreUrl && (
                                                                <a
                                                                    href={safeStoreUrl}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 hover:underline font-semibold text-xs"
                                                                    title={safeStoreUrl}
                                                                >
                                                                    <span className="truncate max-w-[220px]">{formatExternalHost(safeStoreUrl)}</span>
                                                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                                                </a>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="text-2xs text-slate-400 italic">Belum ada kontak tersimpan</span>
                                                    )}
                                                </td>
                                                <td className="px-5 py-3.5 text-right align-top">
                                                    <Link
                                                        to={`/sparepart?search=${encodeURIComponent(sup.nama)}`}
                                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200/80 text-xs font-semibold tabular-nums transition-colors"
                                                        title={`Lihat daftar sparepart dari ${sup.nama}`}
                                                    >
                                                        <Package className="w-3.5 h-3.5 text-slate-400" />
                                                        <span>{(sup._count?.spareparts || 0).toLocaleString("id-ID")}</span>
                                                    </Link>
                                                </td>
                                                <td className="px-5 py-3.5 text-right align-top">
                                                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums border ${
                                                        (sup._count?.supplier_rma || 0) > 0
                                                            ? "bg-amber-50 text-amber-800 border-amber-200"
                                                            : "bg-slate-50 text-slate-500 border-slate-200/80"
                                                    }`}>
                                                        <RotateCcw className="w-3 h-3" />
                                                        <span>{sup._count?.supplier_rma || 0}</span>
                                                    </span>
                                                </td>
                                                {isAdmin && (
                                                    <td className="px-5 py-3.5 text-right align-top">
                                                        <div className="inline-flex items-center justify-end gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedSupplier(sup);
                                                                    setIsModalOpen(true);
                                                                }}
                                                                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                                                                title="Edit Data Distributor"
                                                            >
                                                                <Edit3 className="w-4 h-4" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setDeleteTarget(sup)}
                                                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                                                title="Hapus Distributor"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                )}
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </>
                )}
            </TableContainer>

            {/* Modals */}
            <SupplierModal
                isOpen={isModalOpen}
                onClose={() => {
                    setIsModalOpen(false);
                    setSelectedSupplier(null);
                }}
                supplierToEdit={selectedSupplier}
                onSuccess={fetchSuppliers}
            />

            <ConfirmModal
                isOpen={Boolean(deleteTarget)}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleDelete}
                title="Hapus Data Distributor"
                message={`Apakah Anda yakin ingin menghapus data distributor "${deleteTarget?.nama}"? Jika terdapat riwayat sparepart atau klaim RMA, status akan dinonaktifkan secara aman.`}
                confirmText="Hapus Distributor"
                confirmColor="danger"
            />
        </div>
    );
}
