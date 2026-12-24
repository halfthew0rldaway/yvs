import toast from 'react-hot-toast';
import { useState, useEffect, useMemo, useDeferredValue, useTransition, useCallback } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import api from "../../services/api";
import { Plus, Edit2, Trash2, Wrench, Search, Filter, ArrowUpDown, ChevronLeft, ChevronRight, PackagePlus, History, DollarSign, AlertTriangle, CheckCircle, ExternalLink, X, TrendingUp, Download, Calendar, Building2, FileSpreadsheet, ShoppingCart, Bell, Send, MessageCircle, RotateCcw, QrCode, Camera, ShieldCheck, Award, MapPin, Layers } from "lucide-react";
import ConfirmModal from "../../components/ConfirmModal";
import TableContainer from "../../components/common/TableContainer";
import Pagination from "../../components/common/Pagination";
import TableEmptyState from "../../components/common/TableEmptyState";
import TableLoadingState from "../../components/common/TableLoadingState";
import RestockManifestModal from "../../components/RestockManifestModal";
import StockOpnameModal from "../../components/StockOpnameModal";
import SparepartQrModal from "../../components/SparepartQrModal";
import CameraScannerModal from "../../components/CameraScannerModal";
import FilterPopover from "../../components/FilterPopover";
import PageHeader from "../../components/common/PageHeader";
import { loadPersistedFilters, savePersistedFilters, subscribeFilterReset } from "../../utils/filterPersistence";

function formatRupiah(num) {
    return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(num || 0);
}

function formatSparepartDisplayName(s) {
    const nama = (s?.nama || "").trim();
    const brand = s?.brand?.nama && s.brand.nama.toLowerCase() !== "lainnya" ? s.brand.nama.trim() : "";
    if (!brand) return nama;
    const escapedBrand = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escapedBrand}\\b`, "i").test(nama)) return nama;
    return `${brand} ${nama}`;
}

const PERIOD_LABELS = {
    all: "Semua Periode",
    active_2024: "Aktif (2024–2026)",
    mid_2020: "Menengah (2020–2023)",
    legacy_old: "Stok Lama (< 2020)",
    no_year: "Tanpa Tahun"
};

export default function SparepartList() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { hasPermission } = useAuth();
    const isAdmin = hasPermission("inventory.manage");
    const canViewRma = hasPermission("suppliers.view");
    const canManageRma = hasPermission("suppliers.manage");
    const [spareparts, setSpareparts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [qrModalTarget, setQrModalTarget] = useState(null);
    const [isScannerOpen, setIsScannerOpen] = useState(false);

    function handleScanSuccess(decodedText) {
        setIsScannerOpen(false);
        let code = decodedText.trim();
        // Support scanning direct ERP URL from QR code or raw SKU text
        if (code.includes("/sparepart?")) {
            try {
                const parsed = new URL(code, window.location.origin);
                const q = parsed.searchParams.get("search") || parsed.searchParams.get("q");
                if (q) code = q;
            } catch (_) {}
        }
        setSearchQuery(code);
        toast.success(`Berhasil memindai barcode sparepart: ${code}`);
    }

    // Filter & Sort States (Persisted per login session; URL ?search= takes priority for QR scans)
    const initialSearch = searchParams.get("search") || searchParams.get("q") || "";
    const persistedFilters = useMemo(() => loadPersistedFilters("sparepart", {
        selectedCategories: [],
        selectedSubCategories: [],
        selectedBrands: [],
        locationFilter: "all",
        periodFilter: "all",
        stockStatusFilter: "all",
        priceFilter: "all",
        sortBy: "nama_asc",
        itemsPerPage: 20,
    }), []);
    const [searchQuery, setSearchQuery] = useState(initialSearch);
    const [selectedCategories, setSelectedCategories] = useState(persistedFilters.selectedCategories);
    const [selectedSubCategories, setSelectedSubCategories] = useState(persistedFilters.selectedSubCategories);
    const [selectedBrands, setSelectedBrands] = useState(persistedFilters.selectedBrands);
    const [locationFilter, setLocationFilter] = useState(persistedFilters.locationFilter);
    const [periodFilter, setPeriodFilter] = useState(persistedFilters.periodFilter);
    const [stockStatusFilter, setStockStatusFilter] = useState(persistedFilters.stockStatusFilter); // 'all', 'low', 'out', 'available'
    const [priceFilter, setPriceFilter] = useState(persistedFilters.priceFilter); // 'all', 'zero', 'priced'
    const [isFilterOpen, setIsFilterOpen] = useState(false);
    const [sortBy, setSortBy] = useState(persistedFilters.sortBy);

    // Sync search query when URL parameters change (e.g. from global scanner or external QR tap)
    useEffect(() => {
        const query = searchParams.get("search") || searchParams.get("q");
        if (query !== null && query !== undefined) {
            setSearchQuery(query);
        }
    }, [searchParams]);

    // Quick Restock Modal State
    const [restockModalTarget, setRestockModalTarget] = useState(null);
    const [restockQty, setRestockQty] = useState("");
    const [restockHPP, setRestockHPP] = useState("");
    const [restockSupplier, setRestockSupplier] = useState("");
    const [restockFaktur, setRestockFaktur] = useState("");
    const [restockTanggal, setRestockTanggal] = useState(new Date().toISOString().split("T")[0]);
    const [restockNotes, setRestockNotes] = useState("");
    const [submittingRestock, setSubmittingRestock] = useState(false);

    // Usage & Restock History Modal State
    const [historyModalTarget, setHistoryModalTarget] = useState(null);
    const [historyTab, setHistoryTab] = useState("usage"); // "usage" | "restock"
    const [usageHistoryData, setUsageHistoryData] = useState(null);
    const [itemRestockLogs, setItemRestockLogs] = useState([]);
    const [loadingHistory, setLoadingHistory] = useState(false);

    // Global Restock Logs Modal State
    const [isGlobalRestockModalOpen, setIsGlobalRestockModalOpen] = useState(false);
    const [globalRestockLogs, setGlobalRestockLogs] = useState([]);
    const [loadingGlobalRestock, setLoadingGlobalRestock] = useState(false);
    const [globalRestockSearch, setGlobalRestockSearch] = useState("");
    const [globalRestockSupplier, setGlobalRestockSupplier] = useState("all");
    const [globalRestockStartDate, setGlobalRestockStartDate] = useState("");
    const [globalRestockEndDate, setGlobalRestockEndDate] = useState("");
    const [globalRestockIncludeMigration, setGlobalRestockIncludeMigration] = useState(false);
    const [globalRestockPage, setGlobalRestockPage] = useState(1);
    const GLOBAL_RESTOCK_PAGE_SIZE = 50;

    // Restock Manifest Modal State
    const [isRestockManifestOpen, setIsRestockManifestOpen] = useState(false);
    const [isOpnameModalOpen, setIsOpnameModalOpen] = useState(false);

    // Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(persistedFilters.itemsPerPage);

    // Persist filters across refreshes until logout/relogin
    useEffect(() => {
        savePersistedFilters("sparepart", {
            selectedCategories,
            selectedSubCategories,
            selectedBrands,
            locationFilter,
            periodFilter,
            stockStatusFilter,
            priceFilter,
            sortBy,
            itemsPerPage,
        });
    }, [selectedCategories, selectedSubCategories, selectedBrands, locationFilter, periodFilter, stockStatusFilter, priceFilter, sortBy, itemsPerPage]);

    useEffect(() => subscribeFilterReset(() => {
        setSelectedCategories([]);
        setSelectedSubCategories([]);
        setSelectedBrands([]);
        setLocationFilter("all");
        setPeriodFilter("all");
        setStockStatusFilter("all");
        setPriceFilter("all");
        setSortBy("nama_asc");
        setItemsPerPage(20);
    }), []);

    // Reset pagination to page 1 whenever filters change
    useEffect(() => {
        setCurrentPage(1);
    }, [searchQuery, selectedCategories, selectedSubCategories, selectedBrands, locationFilter, periodFilter, stockStatusFilter, priceFilter, sortBy]);

    useEffect(() => {
        setGlobalRestockPage(1);
    }, [globalRestockSearch, globalRestockSupplier, globalRestockStartDate, globalRestockEndDate, globalRestockIncludeMigration]);

    useEffect(() => {
        fetchSpareparts();
    }, []);

    async function fetchSpareparts() {
        try {
            const res = await api.get("/sparepart");
            setSpareparts(res.data);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    }

    function handleDeleteClick(sparepart) {
        setDeleteTarget(sparepart);
    }

    async function executeDelete() {
        if (!deleteTarget) return;
        try {
            await api.delete(`/sparepart/${deleteTarget.id}`);
            setSpareparts(spareparts.filter((s) => s.id !== deleteTarget.id));
            setDeleteTarget(null);
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal menghapus");
            setDeleteTarget(null);
        }
    }

    // Reminder Restock untuk Teknisi ke Admin
    async function handleReminderRestock(sparepart) {
        try {
            const res = await api.post(`/sparepart/${sparepart.id}/reminder-restock`);
            const brand = sparepart.brand?.nama && sparepart.brand.nama.toLowerCase() !== "lainnya" ? `${sparepart.brand.nama} ` : "";
            const fullName = `${brand}${sparepart.nama}`;
            toast.success(`Pengingat restock untuk "${fullName}" terkirim ke Admin!`, { duration: 4000 });
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal mengirim pengingat ke Admin");
        }
    }

    // Quick Restock Handlers
    function handleOpenRestock(sparepart) {
        setRestockModalTarget(sparepart);
        setRestockQty("");
        setRestockHPP(sparepart.harga_beli ? String(sparepart.harga_beli) : "");
        setRestockSupplier("");
        setRestockFaktur("");
        setRestockTanggal(new Date().toISOString().split("T")[0]);
        setRestockNotes("");
    }

    async function handleSaveRestock(e) {
        e.preventDefault();
        if (!restockModalTarget) return;
        if (!restockQty || Number(restockQty) <= 0) {
            toast.error("Jumlah unit masuk minimal 1");
            return;
        }

        setSubmittingRestock(true);
        try {
            const payload = {
                jumlah_masuk: Number(restockQty),
                catatan: restockNotes,
                supplier_nama: restockSupplier || "Distributor Umum",
                nomor_faktur: restockFaktur,
                tanggal_beli: restockTanggal
            };
            if (restockHPP) {
                payload.harga_beli_baru = Number(restockHPP);
            }

            const res = await api.post(`/sparepart/${restockModalTarget.id}/restock`, payload);
            toast.success(res.data.message || "Stok berhasil ditambahkan!");
            
            // Update state
            setSpareparts(prev => prev.map(s => s.id === restockModalTarget.id ? res.data.data : s));
            setRestockModalTarget(null);
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal menambah stok");
        } finally {
            setSubmittingRestock(false);
        }
    }

    // Usage & Restock History Handlers
    async function handleOpenUsageHistory(sparepart, initialTab = "usage") {
        setHistoryModalTarget(sparepart);
        setHistoryTab(initialTab);
        setUsageHistoryData(null);
        setItemRestockLogs([]);
        setLoadingHistory(true);
        try {
            const [usageRes, restockRes] = await Promise.all([
                api.get(`/sparepart/${sparepart.id}/usage-history`),
                api.get(`/sparepart/${sparepart.id}/restock-history`).catch(() => ({ data: [] }))
            ]);
            setUsageHistoryData(usageRes.data);
            setItemRestockLogs(restockRes.data || []);
        } catch (err) {
            toast.error("Gagal memuat riwayat suku cadang");
        } finally {
            setLoadingHistory(false);
        }
    }

    // Global Restock Logs Handlers
    async function handleOpenGlobalRestock() {
        setIsGlobalRestockModalOpen(true);
        setLoadingGlobalRestock(true);
        setGlobalRestockSearch("");
        setGlobalRestockSupplier("all");
        setGlobalRestockStartDate("");
        setGlobalRestockEndDate("");
        try {
            const res = await api.get("/sparepart/restock-logs/all");
            setGlobalRestockLogs(res.data || []);
        } catch (err) {
            toast.error("Gagal memuat log audit pengadaan");
        } finally {
            setLoadingGlobalRestock(false);
        }
    }

    async function handleExportRestockExcel() {
        if (filteredGlobalRestockLogs.length === 0) {
            toast.error("Tidak ada data log pengadaan untuk diekspor");
            return;
        }

        const exportData = filteredGlobalRestockLogs.map((log, index) => ({
            "No": index + 1,
            "Tanggal Pembelian": new Date(log.tanggal_beli || log.created_at).toLocaleDateString("id-ID", {
                day: "2-digit",
                month: "short",
                year: "numeric"
            }),
            "No. Faktur": log.nomor_faktur || "-",
            "Nama Suku Cadang": log.sparepart?.nama || "Sparepart",
            "Brand": log.sparepart?.brand?.nama || "-",
            "Kategori": log.sparepart?.kategori || "-",
            "Supplier / Distributor": log.supplier_nama || "Distributor Umum",
            "Qty Masuk (Pcs)": log.jumlah_masuk,
            "HPP Satuan (Rp)": log.harga_beli_pcs,
            "Total Nilai (Rp)": log.harga_beli_pcs * log.jumlah_masuk,
            "Admin Penginput": log.user_nama || "Admin",
            "Catatan": log.catatan || "-"
        }));

        // Dynamic import: XLSX is only downloaded on demand when user clicks Export
        const XLSX = await import("xlsx");
        const ws = XLSX.utils.json_to_sheet(exportData);
        ws['!cols'] = [
            { wch: 6 },
            { wch: 18 },
            { wch: 18 },
            { wch: 30 },
            { wch: 15 },
            { wch: 15 },
            { wch: 25 },
            { wch: 16 },
            { wch: 18 },
            { wch: 18 },
            { wch: 18 },
            { wch: 32 }
        ];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Audit Pengadaan");

        const dateStr = new Date().toISOString().split("T")[0];
        XLSX.writeFile(wb, `Rekap_Pengadaan_Sparepart_${dateStr}.xlsx`);
        toast.success("Berhasil mengekspor rekap audit pengadaan ke Excel!");
    }


    // Deferred search input value for non-blocking 60 FPS typing
    const deferredSearchQuery = useDeferredValue(searchQuery);

    // Memoize category, sub-category, location, and brand aggregations from dataset
    const { categories, subCategories, locations, brands } = useMemo(() => {
        const categoriesRaw = new Set();
        const subCategoriesRaw = new Set();
        const locationsCount = new Map();
        const brandsRaw = new Set();
        spareparts.forEach(s => {
            if (s.kategori) {
                s.kategori.split(',').map(c => c.trim()).forEach(c => categoriesRaw.add(c));
            }
            if (s.sub_kategori) subCategoriesRaw.add(s.sub_kategori);
            const loc = (s.lokasi_rak || "PUSAT").trim().toUpperCase();
            locationsCount.set(loc, (locationsCount.get(loc) || 0) + 1);
            if (s.brand?.nama) brandsRaw.add(s.brand.nama);
        });
        const sortedLocations = Array.from(locationsCount.entries())
            .sort((a, b) => {
                if (a[0] === "PUSAT") return -1;
                if (b[0] === "PUSAT") return 1;
                return b[1] - a[1];
            })
            .map(([name, count]) => ({ name, count }));
        return {
            categories: Array.from(categoriesRaw).sort(),
            subCategories: Array.from(subCategoriesRaw).sort(),
            locations: sortedLocations,
            brands: Array.from(brandsRaw).sort()
        };
    }, [spareparts]);

    const hasActiveFilters = Boolean(
        deferredSearchQuery.trim() ||
        stockStatusFilter !== "all" ||
        priceFilter !== "all" ||
        locationFilter !== "all" ||
        periodFilter !== "all" ||
        selectedCategories.length > 0 ||
        selectedSubCategories.length > 0 ||
        selectedBrands.length > 0
    );

    const activePopoverCount =
        (stockStatusFilter !== "all" ? 1 : 0) +
        (priceFilter !== "all" ? 1 : 0) +
        (locationFilter !== "all" ? 1 : 0) +
        (periodFilter !== "all" ? 1 : 0) +
        selectedCategories.length +
        selectedSubCategories.length +
        selectedBrands.length;

    function resetAllFilters() {
        setStockStatusFilter("all");
        setPriceFilter("all");
        setLocationFilter("all");
        setPeriodFilter("all");
        setSelectedCategories([]);
        setSelectedSubCategories([]);
        setSelectedBrands([]);
    }

    // Apply Filter & Sort with useMemo
    const processedSpareparts = useMemo(() => {
        const query = (deferredSearchQuery || "").trim().toLowerCase();
        let filtered = spareparts.filter(s => {
            const fullName = formatSparepartDisplayName(s);
            const matchSearch = !query ||
                fullName.toLowerCase().includes(query) ||
                (s.sub_kategori || "").toLowerCase().includes(query) ||
                (s.lokasi_rak || "").toLowerCase().includes(query) ||
                (s.supplier?.nama || s.distributor_nama || "").toLowerCase().includes(query);
            const itemCats = s.kategori ? s.kategori.split(',').map(c => c.trim()) : [];
            const matchCategory = selectedCategories.length === 0 || selectedCategories.some(c => itemCats.includes(c));
            const matchSubCategory = selectedSubCategories.length === 0 || (s.sub_kategori && selectedSubCategories.includes(s.sub_kategori));
            const matchBrand = selectedBrands.length === 0 || (s.brand && selectedBrands.includes(s.brand.nama));

            const loc = (s.lokasi_rak || "PUSAT").trim().toUpperCase();
            const matchLocation = locationFilter === "all" || loc === locationFilter;

            const yr = s.tahun_masuk_terakhir || null;
            let matchPeriod = true;
            if (periodFilter === "active_2024") {
                matchPeriod = yr !== null && yr >= 2024;
            } else if (periodFilter === "mid_2020") {
                matchPeriod = yr !== null && yr >= 2020 && yr <= 2023;
            } else if (periodFilter === "legacy_old") {
                matchPeriod = yr !== null && yr < 2020;
            } else if (periodFilter === "no_year") {
                matchPeriod = yr === null;
            }

            let matchStock = true;
            if (stockStatusFilter === "low") {
                matchStock = s.stok > 0 && s.stok <= 5;
            } else if (stockStatusFilter === "out") {
                matchStock = s.stok === 0;
            } else if (stockStatusFilter === "available") {
                matchStock = s.stok > 5;
            }

            let matchPrice = true;
            if (priceFilter === "zero") {
                matchPrice = (Number(s.harga) || 0) === 0 || (Number(s.harga_beli) || 0) === 0;
            } else if (priceFilter === "priced") {
                matchPrice = (Number(s.harga) || 0) > 0;
            }

            return matchSearch && matchCategory && matchSubCategory && matchBrand && matchLocation && matchPeriod && matchStock && matchPrice;
        });

        return filtered.sort((a, b) => {
            const aName = formatSparepartDisplayName(a);
            const bName = formatSparepartDisplayName(b);
            switch (sortBy) {
                case "nama_asc": return aName.localeCompare(bName);
                case "nama_desc": return bName.localeCompare(aName);
                case "stok_asc": return (a.stok || 0) - (b.stok || 0);
                case "stok_desc": return (b.stok || 0) - (a.stok || 0);
                case "harga_asc": return (a.harga || 0) - (b.harga || 0);
                case "harga_desc": return (b.harga || 0) - (a.harga || 0);
                case "tahun_desc": return (b.tahun_masuk_terakhir || 0) - (a.tahun_masuk_terakhir || 0);
                default: return 0;
            }
        });
    }, [spareparts, deferredSearchQuery, selectedCategories, selectedSubCategories, selectedBrands, locationFilter, periodFilter, stockStatusFilter, priceFilter, sortBy]);

    // Apply Pagination
    const totalPages = Math.ceil(processedSpareparts.length / itemsPerPage) || 1;
    const startIndex = (currentPage - 1) * itemsPerPage;
    const paginatedSpareparts = processedSpareparts.slice(startIndex, startIndex + itemsPerPage);

    // Summary Metrics with useMemo (reflects active filters for instant auditability)
    const { totalInventoryValue, totalPotentialRevenue, totalUnitsInStock, lowStockCount, outOfStockCount } = useMemo(() => {
        let invVal = 0;
        let potRev = 0;
        let units = 0;
        let low = 0;
        let out = 0;

        for (const s of processedSpareparts) {
            const stok = s.stok || 0;
            const hargaBeli = s.harga_beli ?? (s.harga ? Math.round(s.harga * 0.7) : 0);
            invVal += hargaBeli * stok;
            potRev += (s.harga || 0) * stok;
            units += stok;
            if (stok > 0 && stok <= 5) low++;
            else if (stok === 0) out++;
        }

        return {
            totalInventoryValue: invVal,
            totalPotentialRevenue: potRev,
            totalUnitsInStock: units,
            lowStockCount: low,
            outOfStockCount: out
        };
    }, [processedSpareparts]);

    // Global Restock Filtering & KPI Calculations (memoized + paginated for 7k+ rows)
    const uniqueSuppliers = useMemo(() => Array.from(new Set(
        globalRestockLogs.map(l => l.supplier_nama?.trim()).filter(Boolean)
    )).sort(), [globalRestockLogs]);

    const filteredGlobalRestockLogs = useMemo(() => globalRestockLogs.filter(log => {
        if (!globalRestockIncludeMigration && String(log.nomor_faktur || "").startsWith("MIG-")) {
            return false;
        }
        if (globalRestockSearch) {
            const q = globalRestockSearch.toLowerCase();
            const matchSearch = (
                log.sparepart?.nama?.toLowerCase().includes(q) ||
                log.supplier_nama?.toLowerCase().includes(q) ||
                log.nomor_faktur?.toLowerCase().includes(q) ||
                log.user_nama?.toLowerCase().includes(q) ||
                log.catatan?.toLowerCase().includes(q)
            );
            if (!matchSearch) return false;
        }

        if (globalRestockSupplier !== "all") {
            const suppName = log.supplier_nama || "Distributor Umum";
            if (suppName !== globalRestockSupplier) {
                return false;
            }
        }

        const logDate = new Date(log.tanggal_beli || log.created_at);
        if (globalRestockStartDate) {
            const start = new Date(globalRestockStartDate);
            start.setHours(0, 0, 0, 0);
            if (logDate < start) return false;
        }
        if (globalRestockEndDate) {
            const end = new Date(globalRestockEndDate);
            end.setHours(23, 59, 59, 999);
            if (logDate > end) return false;
        }

        return true;
    }), [globalRestockLogs, globalRestockIncludeMigration, globalRestockSearch, globalRestockSupplier, globalRestockStartDate, globalRestockEndDate]);

    const globalRestockTotalPages = Math.ceil(filteredGlobalRestockLogs.length / GLOBAL_RESTOCK_PAGE_SIZE) || 1;
    const paginatedGlobalRestockLogs = useMemo(() => {
        const start = (globalRestockPage - 1) * GLOBAL_RESTOCK_PAGE_SIZE;
        return filteredGlobalRestockLogs.slice(start, start + GLOBAL_RESTOCK_PAGE_SIZE);
    }, [filteredGlobalRestockLogs, globalRestockPage]);

    const totalRestockEntries = filteredGlobalRestockLogs.length;
    const totalRestockUnits = useMemo(() => filteredGlobalRestockLogs.reduce((sum, l) => sum + (Number(l.jumlah_masuk) || 0), 0), [filteredGlobalRestockLogs]);
    const totalRestockSpend = useMemo(() => filteredGlobalRestockLogs.reduce((sum, l) => sum + ((Number(l.harga_beli_pcs) || 0) * (Number(l.jumlah_masuk) || 0)), 0), [filteredGlobalRestockLogs]);

    return (
        <div className="space-y-6">
            <PageHeader
                icon={Wrench}
                title="Manajemen Sparepart & Logistik"
                subtitle="Kelola stok, harga modal (HPP), quick restock, dan audit pemakaian suku cadang"
                actions={(isAdmin || canViewRma) && (
                    <>
                        {isAdmin && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => setIsOpnameModalOpen(true)}
                                    className="h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-blue-50 text-blue-700 rounded-xl text-xs font-semibold transition-all shadow-2xs whitespace-nowrap shrink-0 cursor-pointer"
                                    title="Stock Opname Mobile via Scan QR"
                                >
                                    <QrCode className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                    <span>Stock Opname</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleOpenGlobalRestock}
                                    className="h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold transition-all shadow-2xs whitespace-nowrap shrink-0 cursor-pointer"
                                    title="Log Pengadaan & Restok"
                                >
                                    <History className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                    <span>Log Restok</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsRestockManifestOpen(true)}
                                    className="h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold transition-all shadow-2xs whitespace-nowrap shrink-0 cursor-pointer"
                                    title="Daftar Belanja Supplier"
                                >
                                    <ShoppingCart className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                    <span>Belanja Supplier</span>
                                    {(lowStockCount + outOfStockCount) > 0 && (
                                        <span className="px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-full text-2xs font-bold tabular-nums leading-none whitespace-nowrap shrink-0">
                                            {lowStockCount + outOfStockCount}
                                        </span>
                                    )}
                                </button>
                            </>
                        )}
                        {canViewRma && (
                            <Link
                                to="/rma"
                                className="h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold transition-all shadow-2xs whitespace-nowrap shrink-0"
                                title="Klaim RMA Supplier"
                            >
                                <RotateCcw className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                <span>Klaim RMA</span>
                            </Link>
                        )}
                        {isAdmin && (
                            <Link
                                to="/sparepart/tambah"
                                className="h-9 inline-flex items-center justify-center gap-1.5 px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors shadow-xs whitespace-nowrap shrink-0"
                            >
                                <Plus className="w-4 h-4 shrink-0" />
                                <span>Tambah Sparepart</span>
                            </Link>
                        )}
                    </>
                )}
            />

            {/* Inventory Valuation & KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs min-w-0">
                    <div className="flex items-center justify-between gap-2 text-slate-500 mb-2">
                        <span className="text-2xs sm:text-xs font-semibold uppercase tracking-wider truncate">Total Item & Stok</span>
                        <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                            <Wrench className="w-4 h-4" />
                        </div>
                    </div>
                    <h3 className="text-base xs:text-lg sm:text-xl font-bold text-slate-900 tabular-nums tracking-tight truncate">{processedSpareparts.length.toLocaleString("id-ID")} Jenis</h3>
                    <p className="text-xs text-slate-500 mt-1 truncate">
                        Total {totalUnitsInStock.toLocaleString("id-ID")} unit fisik{hasActiveFilters ? " (terfilter)" : " di gudang"}
                    </p>
                </div>

                {isAdmin ? (
                    <>
                        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs min-w-0">
                            <div className="flex items-center justify-between gap-2 text-slate-500 mb-2">
                                <span className="text-2xs sm:text-xs font-semibold uppercase tracking-wider truncate">Nilai Modal Aset (HPP)</span>
                                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                                    <DollarSign className="w-4 h-4" />
                                </div>
                            </div>
                            <h3 className="text-base xs:text-lg sm:text-xl font-bold text-slate-900 tabular-nums tracking-tight truncate" title={formatRupiah(totalInventoryValue)}>{formatRupiah(totalInventoryValue)}</h3>
                            <p className="text-xs text-emerald-600 font-medium mt-1 truncate">Nilai modal aset tersimpan</p>
                        </div>

                        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs min-w-0">
                            <div className="flex items-center justify-between gap-2 text-slate-500 mb-2">
                                <span className="text-2xs sm:text-xs font-semibold uppercase tracking-wider truncate">Potensi Omset Jual</span>
                                <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                                    <TrendingUp className="w-4 h-4" />
                                </div>
                            </div>
                            <h3 className="text-base xs:text-lg sm:text-xl font-bold text-slate-900 tabular-nums tracking-tight truncate" title={formatRupiah(totalPotentialRevenue)}>{formatRupiah(totalPotentialRevenue)}</h3>
                            <p className="text-xs text-slate-500 mt-1 truncate">Potensi margin: {formatRupiah(totalPotentialRevenue - totalInventoryValue)}</p>
                        </div>
                    </>
                ) : (
                    <>
                        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs min-w-0">
                            <div className="flex items-center justify-between gap-2 text-slate-500 mb-2">
                                <span className="text-2xs sm:text-xs font-semibold uppercase tracking-wider truncate">Stok Aman (&gt; 5 Unit)</span>
                                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                                    <CheckCircle className="w-4 h-4" />
                                </div>
                            </div>
                            <h3 className="text-base xs:text-lg sm:text-xl font-bold text-slate-900 tabular-nums truncate">{spareparts.filter(s => s.stok > 5).length} Jenis</h3>
                            <p className="text-xs text-emerald-600 font-medium mt-1 truncate">Stok siap dipasang teknisi</p>
                        </div>

                        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs min-w-0">
                            <div className="flex items-center justify-between gap-2 text-slate-500 mb-2">
                                <span className="text-2xs sm:text-xs font-semibold uppercase tracking-wider truncate">Stok Menipis (1-5)</span>
                                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                                    <AlertTriangle className="w-4 h-4" />
                                </div>
                            </div>
                            <h3 className="text-base xs:text-lg sm:text-xl font-bold text-amber-600 tabular-nums truncate">{lowStockCount} Jenis</h3>
                            <p className="text-xs text-amber-600 font-medium mt-1 truncate">Gunakan tombol "Ingatkan Admin"</p>
                        </div>
                    </>
                )}

                <div
                    onClick={() => isAdmin && setIsRestockManifestOpen(true)}
                    className={`bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs min-w-0 ${isAdmin ? "cursor-pointer hover:border-amber-300 hover:shadow-sm group" : ""} transition-all`}
                    title={isAdmin ? "Klik untuk membuka Generator Daftar Belanja Supplier" : undefined}
                >
                    <div className="flex items-center justify-between gap-2 text-slate-500 mb-2">
                        <span className="text-2xs sm:text-xs font-semibold uppercase tracking-wider truncate group-hover:text-amber-700 transition-colors">
                            {isAdmin ? "Status Restock" : "Kebutuhan Restock"}
                        </span>
                        <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 group-hover:bg-amber-100 transition-colors">
                            <AlertTriangle className="w-4 h-4" />
                        </div>
                    </div>
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="text-base xs:text-lg sm:text-xl font-bold text-amber-600 tabular-nums whitespace-nowrap">{lowStockCount} Menipis</span>
                        <span className="text-xs sm:text-sm font-bold text-red-600 tabular-nums whitespace-nowrap">/ {outOfStockCount} Habis</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 truncate">
                        {isAdmin ? "Buka Daftar Belanja WhatsApp →" : `${outOfStockCount} item habis tidak dapat dipasang`}
                    </p>
                </div>
            </div>

            {/* Compact Single-Row Toolbar + Floating Filter Popover */}
            <div className="bg-white rounded-2xl shadow-2xs border border-slate-200/90 p-3 sm:p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                    {/* Search Input */}
                    <div className="flex-1 min-w-0 relative">
                        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                            <Search className="h-4 w-4 text-slate-400" />
                        </div>
                        <input
                            type="text"
                            placeholder="Cari nama, SKU, atau barcode suku cadang..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Escape") {
                                    setSearchQuery("");
                                }
                            }}
                            className="block w-full h-10 pl-10 pr-9 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-colors"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery("")}
                                className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded-md transition-colors cursor-pointer"
                                title="Hapus pencarian (Esc)"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    {/* Right Controls: Scan Barcode + Floating Filter Popover + Sort */}
                    <div className="flex items-center gap-2 shrink-0 justify-end">
                        <button
                            type="button"
                            onClick={() => setIsScannerOpen(true)}
                            className="h-10 inline-flex items-center justify-center gap-1.5 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-semibold transition-all shadow-2xs shrink-0 cursor-pointer whitespace-nowrap"
                            title="Pindai Barcode / QR Label Fisik Sparepart dengan Kamera"
                        >
                            <Camera className="w-4 h-4 shrink-0" />
                            <span className="hidden xs:inline">Scan</span>
                        </button>

                        <FilterPopover
                            isOpen={isFilterOpen}
                            onToggle={() => setIsFilterOpen((v) => !v)}
                            onClose={() => setIsFilterOpen(false)}
                            activeCount={activePopoverCount}
                            onReset={resetAllFilters}
                            title="Filter Sparepart"
                            subtitle="Saring berdasarkan lokasi, periode masuk, jenis barang, status stok, kategori, dan merek"
                            panelClassName="sm:w-[680px]"
                        >
                            {/* Location / Branch Filter */}
                            {locations.length > 1 && (
                                <div className="space-y-2 pb-3 border-b border-slate-200/70">
                                    <span className="text-2xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                                        <MapPin className="w-3 h-3 text-blue-600" />
                                        Lokasi / Cabang
                                    </span>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => setLocationFilter("all")}
                                            className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                                locationFilter === "all"
                                                    ? "bg-blue-600 text-white shadow-xs"
                                                    : "bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100"
                                            }`}
                                        >
                                            <span>Semua Lokasi</span>
                                        </button>
                                        {locations.map(loc => (
                                            <button
                                                key={loc.name}
                                                type="button"
                                                onClick={() => setLocationFilter(loc.name)}
                                                className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                                    locationFilter === loc.name
                                                        ? "bg-blue-600 text-white shadow-xs"
                                                        : "bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100"
                                                }`}
                                            >
                                                <span>{loc.name}</span>
                                                <span className={`px-1.5 py-0.5 rounded-md text-2xs font-bold tabular-nums leading-none ${
                                                    locationFilter === loc.name ? "bg-white/20 text-white" : "bg-slate-200/80 text-slate-700"
                                                }`}>{loc.count}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Period / Stock Freshness Filter */}
                            <div className="space-y-2 pb-3 border-b border-slate-200/70">
                                <span className="text-2xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                                    <Calendar className="w-3 h-3 text-blue-600" />
                                    Periode Masuk Terakhir
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {Object.entries(PERIOD_LABELS).map(([key, label]) => (
                                        <button
                                            key={key}
                                            type="button"
                                            onClick={() => setPeriodFilter(key)}
                                            className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                                periodFilter === key
                                                    ? "bg-blue-600 text-white shadow-xs"
                                                    : "bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100"
                                            }`}
                                        >
                                            <span>{label}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Stock Status */}
                            <div className="space-y-2">
                                <span className="text-2xs font-bold text-slate-500 uppercase tracking-wider block">
                                    Status Stok
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => setStockStatusFilter("all")}
                                        className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            stockStatusFilter === "all"
                                                ? "bg-blue-600 text-white shadow-xs"
                                                : "bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100"
                                        }`}
                                    >
                                        <span>Semua</span>
                                        <span className={`px-1.5 py-0.5 rounded-md text-2xs font-bold tabular-nums leading-none ${
                                            stockStatusFilter === "all" ? "bg-white/20 text-white" : "bg-slate-200/80 text-slate-700"
                                        }`}>{spareparts.length}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setStockStatusFilter("low")}
                                        className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            stockStatusFilter === "low"
                                                ? "bg-amber-600 text-white shadow-xs"
                                                : "bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100"
                                        }`}
                                    >
                                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                        <span>Menipis (1–5)</span>
                                        <span className={`px-1.5 py-0.5 rounded-md text-2xs font-bold tabular-nums leading-none ${
                                            stockStatusFilter === "low" ? "bg-white/20 text-white" : "bg-amber-200/70 text-amber-900"
                                        }`}>{spareparts.filter(s => (s.stok || 0) > 0 && (s.stok || 0) <= 5).length}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setStockStatusFilter("out")}
                                        className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            stockStatusFilter === "out"
                                                ? "bg-red-600 text-white shadow-xs"
                                                : "bg-red-50 border border-red-200 text-red-700 hover:bg-red-100"
                                        }`}
                                    >
                                        <span>Stok Habis</span>
                                        <span className={`px-1.5 py-0.5 rounded-md text-2xs font-bold tabular-nums leading-none ${
                                            stockStatusFilter === "out" ? "bg-white/20 text-white" : "bg-red-200/70 text-red-800"
                                        }`}>{spareparts.filter(s => (s.stok || 0) === 0).length}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setStockStatusFilter("available")}
                                        className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            stockStatusFilter === "available"
                                                ? "bg-emerald-600 text-white shadow-xs"
                                                : "bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100"
                                        }`}
                                    >
                                        <span>Stok Aman (&gt; 5)</span>
                                        <span className={`px-1.5 py-0.5 rounded-md text-2xs font-bold tabular-nums leading-none ${
                                            stockStatusFilter === "available" ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-700"
                                        }`}>{spareparts.filter(s => (s.stok || 0) > 5).length}</span>
                                    </button>
                                </div>
                            </div>

                            {/* Price Completeness Filter */}
                            <div className="pt-3 border-t border-slate-200/70 space-y-2">
                                <span className="text-2xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                                    <DollarSign className="w-3 h-3 text-blue-600" />
                                    Kelengkapan Harga
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => setPriceFilter("all")}
                                        className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            priceFilter === "all"
                                                ? "bg-blue-600 text-white shadow-xs"
                                                : "bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100"
                                        }`}
                                    >
                                        <span>Semua Harga</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPriceFilter("zero")}
                                        className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            priceFilter === "zero"
                                                ? "bg-rose-600 text-white shadow-xs"
                                                : "bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100"
                                        }`}
                                    >
                                        <span>Harga Belum Diisi (Rp 0)</span>
                                        <span className={`px-1.5 py-0.5 rounded-md text-2xs font-bold tabular-nums leading-none ${
                                            priceFilter === "zero" ? "bg-white/20 text-white" : "bg-rose-200/70 text-rose-800"
                                        }`}>{spareparts.filter(s => (Number(s.harga) || 0) === 0 || (Number(s.harga_beli) || 0) === 0).length}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPriceFilter("priced")}
                                        className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            priceFilter === "priced"
                                                ? "bg-emerald-600 text-white shadow-xs"
                                                : "bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100"
                                        }`}
                                    >
                                        <span>Harga Terisi</span>
                                    </button>
                                </div>
                            </div>

                            {/* Sub-Category, Category & Brand Grid */}
                            <div className="pt-3 border-t border-slate-200/70 grid grid-cols-1 sm:grid-cols-3 gap-4">
                                {subCategories.length > 0 && (
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between">
                                            <span className="text-2xs font-bold text-slate-500 uppercase tracking-wider">
                                                Jenis {selectedSubCategories.length > 0 && `(${selectedSubCategories.length})`}
                                            </span>
                                            {selectedSubCategories.length > 0 && (
                                                <button type="button" onClick={() => setSelectedSubCategories([])} className="text-2xs font-semibold text-rose-600 hover:underline cursor-pointer">
                                                    Hapus
                                                </button>
                                            )}
                                        </div>
                                        <div className="max-h-44 overflow-y-auto custom-scrollbar space-y-1 pr-1">
                                            {subCategories.map(sc => (
                                                <label key={sc} className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors">
                                                    <input
                                                        type="checkbox"
                                                        className="w-3.5 h-3.5 rounded accent-blue-600 cursor-pointer shrink-0"
                                                        checked={selectedSubCategories.includes(sc)}
                                                        onChange={() => {
                                                            setSelectedSubCategories(prev =>
                                                                prev.includes(sc) ? prev.filter(x => x !== sc) : [...prev, sc]
                                                            );
                                                        }}
                                                    />
                                                    <span className="text-xs font-medium text-slate-700 truncate">{sc}</span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-2xs font-bold text-slate-500 uppercase tracking-wider">
                                            Kategori {selectedCategories.length > 0 && `(${selectedCategories.length})`}
                                        </span>
                                        {selectedCategories.length > 0 && (
                                            <button type="button" onClick={() => setSelectedCategories([])} className="text-2xs font-semibold text-rose-600 hover:underline cursor-pointer">
                                                Hapus
                                            </button>
                                        )}
                                    </div>
                                    <div className="max-h-44 overflow-y-auto custom-scrollbar space-y-1 pr-1">
                                        {categories.map(c => (
                                            <label key={c} className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors">
                                                <input
                                                    type="checkbox"
                                                    className="w-3.5 h-3.5 rounded accent-blue-600 cursor-pointer shrink-0"
                                                    checked={selectedCategories.includes(c)}
                                                    onChange={() => {
                                                        setSelectedCategories(prev =>
                                                            prev.includes(c) ? prev.filter(cat => cat !== c) : [...prev, c]
                                                        );
                                                    }}
                                                />
                                                <span className="text-xs font-medium text-slate-700 truncate">{c}</span>
                                            </label>
                                        ))}
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-2xs font-bold text-slate-500 uppercase tracking-wider">
                                            Merek {selectedBrands.length > 0 && `(${selectedBrands.length})`}
                                        </span>
                                        {selectedBrands.length > 0 && (
                                            <button type="button" onClick={() => setSelectedBrands([])} className="text-2xs font-semibold text-rose-600 hover:underline cursor-pointer">
                                                Hapus
                                            </button>
                                        )}
                                    </div>
                                    <div className="max-h-44 overflow-y-auto custom-scrollbar space-y-1 pr-1">
                                        {brands.map(b => (
                                            <label key={b} className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors">
                                                <input
                                                    type="checkbox"
                                                    className="w-3.5 h-3.5 rounded accent-blue-600 cursor-pointer shrink-0"
                                                    checked={selectedBrands.includes(b)}
                                                    onChange={() => {
                                                        setSelectedBrands(prev =>
                                                            prev.includes(b) ? prev.filter(brand => brand !== b) : [...prev, b]
                                                        );
                                                    }}
                                                />
                                                <span className="text-xs font-medium text-slate-700 truncate">{b}</span>
                                            </label>
                                        ))}
                                    </div>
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
                                <option value="nama_asc">Nama (A–Z)</option>
                                <option value="nama_desc">Nama (Z–A)</option>
                                <option value="tahun_desc">Masuk Terbaru</option>
                                <option value="stok_asc">Stok (Terkecil)</option>
                                <option value="stok_desc">Stok (Terbanyak)</option>
                                <option value="harga_asc">Harga (Termurah)</option>
                                <option value="harga_desc">Harga (Termahal)</option>
                            </select>
                        </div>
                    </div>
                </div>

                {/* Compact Active Filter Chips */}
                {activePopoverCount > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 text-xs">
                        <span className="text-2xs font-semibold text-slate-400 uppercase tracking-wider mr-1">Aktif:</span>
                        {locationFilter !== "all" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold text-2xs">
                                <MapPin className="w-3 h-3" />
                                <span>Lokasi: {locationFilter}</span>
                                <button type="button" onClick={() => setLocationFilter("all")} className="hover:text-indigo-950 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        {periodFilter !== "all" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold text-2xs">
                                <Calendar className="w-3 h-3" />
                                <span>{PERIOD_LABELS[periodFilter]}</span>
                                <button type="button" onClick={() => setPeriodFilter("all")} className="hover:text-emerald-950 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        {stockStatusFilter !== "all" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-2xs">
                                <span>
                                    Stok: {stockStatusFilter === "low" ? "Menipis (1–5)" : stockStatusFilter === "out" ? "Habis" : "Aman (> 5)"}
                                </span>
                                <button type="button" onClick={() => setStockStatusFilter("all")} className="hover:text-amber-950 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        {priceFilter !== "all" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold text-2xs">
                                <DollarSign className="w-3 h-3" />
                                <span>{priceFilter === "zero" ? "Harga Belum Diisi (Rp 0)" : "Harga Terisi"}</span>
                                <button type="button" onClick={() => setPriceFilter("all")} className="hover:text-rose-950 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        {selectedSubCategories.map(sc => (
                            <span key={sc} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 font-semibold text-2xs">
                                <Layers className="w-3 h-3" />
                                <span>{sc}</span>
                                <button type="button" onClick={() => setSelectedSubCategories(prev => prev.filter(x => x !== sc))} className="hover:text-sky-900 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        ))}
                        {selectedCategories.map(c => (
                            <span key={c} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-2xs">
                                <span>Kategori: {c}</span>
                                <button type="button" onClick={() => setSelectedCategories(prev => prev.filter(x => x !== c))} className="hover:text-blue-900 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        ))}
                        {selectedBrands.map(b => (
                            <span key={b} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-2xs">
                                <span>Merek: {b}</span>
                                <button type="button" onClick={() => setSelectedBrands(prev => prev.filter(x => x !== b))} className="hover:text-slate-900 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        ))}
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

            <TableContainer
                footer={
                    <Pagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalItems={processedSpareparts.length}
                        pageSize={itemsPerPage}
                        onPageChange={(p) => setCurrentPage(p)}
                        onPageSizeChange={(size) => {
                            setItemsPerPage(size);
                            setCurrentPage(1);
                        }}
                        unitLabel="sparepart"
                        disabled={loading}
                    />
                }
            >
                {loading ? (
                    <TableLoadingState message="Memuat inventaris sparepart..." />
                ) : spareparts.length === 0 ? (
                    <TableEmptyState
                        icon={Wrench}
                        title="Tidak Ada Sparepart"
                        description="Data master sparepart masih kosong di sistem bengkel."
                        actionLabel={isAdmin ? "Tambah Sparepart Baru" : undefined}
                        onAction={isAdmin ? () => navigate("/sparepart/tambah") : undefined}
                    />
                ) : (
                    <>
                        {/* Mobile Card View (< sm) - inventory rows flattened into stacked cards */}
                        <div className="lg:hidden divide-y divide-slate-100">
                            {paginatedSpareparts.length === 0 ? (
                                <div className="px-4 py-12 text-center text-slate-500 text-xs">
                                    Tidak ada data yang cocok dengan pencarian atau filter.
                                </div>
                            ) : (
                                paginatedSpareparts.map((s, i) => {
                                    const hpp = s.harga_beli || Math.round(s.harga * 0.7);
                                    const margin = s.harga - hpp;
                                    const marginPercent = s.harga > 0 ? Math.round((margin / s.harga) * 100) : 0;
                                    const brandName = s.brand?.nama && s.brand.nama.toLowerCase() !== "lainnya" ? s.brand.nama : "";

                                    return (
                                        <div
                                            key={s.id}
                                            onClick={(e) => {
                                                if (e.target.closest('button, a, input, select, textarea, label, [role="button"]')) return;
                                                handleOpenUsageHistory(s);
                                            }}
                                            className="p-3.5 active:bg-blue-50/60 transition-colors cursor-pointer mobile-card-row tap-press"
                                        >
                                            {/* Title row */}
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="text-3xs font-mono text-slate-400 shrink-0">#{startIndex + i + 1}</span>
                                                        <p className="font-bold text-sm text-slate-900 truncate">
                                                            {formatSparepartDisplayName(s)}
                                                        </p>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                                        <span className="text-2xs text-slate-500">{s.sub_kategori ? `${s.sub_kategori} · ${s.kategori}` : s.kategori}</span>
                                                        {s.lokasi_rak && (
                                                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-2xs font-semibold">
                                                                <MapPin className="w-2.5 h-2.5 shrink-0" />
                                                                {s.lokasi_rak}
                                                            </span>
                                                        )}
                                                        {s.tahun_masuk_terakhir && (
                                                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-2xs font-medium tabular-nums">
                                                                {s.tahun_masuk_terakhir}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <span className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-3xs font-bold border whitespace-nowrap ${
                                                    s.stok <= 2
                                                        ? "bg-red-50 text-red-700 border-red-200"
                                                        : s.stok <= 5
                                                        ? "bg-amber-50 text-amber-700 border-amber-200"
                                                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                }`}>
                                                    {s.stok} unit
                                                </span>
                                            </div>

                                            {/* Supplier + warranty badges */}
                                            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                                {(s.supplier?.nama || s.distributor_nama) && (
                                                    <span className="inline-flex items-center gap-1 text-3xs text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-md font-medium max-w-full">
                                                        <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                                                        <span className="truncate">{s.supplier?.nama || s.distributor_nama}</span>
                                                    </span>
                                                )}
                                                {s.has_garansi_distri && (
                                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-3xs font-bold border bg-blue-50 text-blue-700 border-blue-200">
                                                        <ShieldCheck className="w-3 h-3 shrink-0" />
                                                        {s.tipe_garansi_distri || "Garansi"}
                                                    </span>
                                                )}
                                            </div>

                                            {/* Price row */}
                                            <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-slate-100/80">
                                                <div className="min-w-0">
                                                    <p className="text-3xs text-slate-400 font-semibold uppercase">Harga Jual</p>
                                                    <p className="text-xs font-bold text-slate-900 font-mono">{formatRupiah(s.harga)}</p>
                                                </div>
                                                {isAdmin && (
                                                    <div className="text-right">
                                                        <p className="text-3xs text-slate-400 font-semibold uppercase">Margin</p>
                                                        <p className="text-xs font-semibold text-emerald-600 font-mono">
                                                            +{formatRupiah(margin)} <span className="text-3xs text-slate-400">({marginPercent}%)</span>
                                                        </p>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Action row */}
                                            <div className="flex items-center justify-between gap-1 mt-2 pt-2 border-t border-slate-100/80">
                                                <button
                                                    onClick={() => handleOpenUsageHistory(s)}
                                                    className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 text-slate-700 rounded-lg text-3xs font-semibold"
                                                    title="Lihat riwayat tiket yang menggunakan part ini"
                                                >
                                                    <History className="w-3 h-3 text-slate-500" />
                                                    Audit
                                                </button>
                                                <div className="flex items-center gap-1">
                                                    {canManageRma && (
                                                        <Link
                                                            to={`/rma/tambah?sparepart_id=${s.id}`}
                                                            className="p-2 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                                                            title="Klaim Retur Garansi Distributor (RMA)"
                                                        >
                                                            <RotateCcw className="w-4 h-4" />
                                                        </Link>
                                                    )}
                                                    {isAdmin ? (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() => setQrModalTarget(s)}
                                                                className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                                title="Cetak Stiker Label & QR Code Part"
                                                            >
                                                                <QrCode className="w-4 h-4" />
                                                            </button>
                                                            <button
                                                                onClick={() => handleOpenRestock(s)}
                                                                className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                                title="Quick Restock / Tambah Stok"
                                                            >
                                                                <PackagePlus className="w-4 h-4" />
                                                            </button>
                                                            <button
                                                                onClick={() => handleDeleteClick(s)}
                                                                className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                                                title="Hapus"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        </>
                                                    ) : s.stok <= 5 ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleReminderRestock(s)}
                                                            className="inline-flex items-center gap-1 px-2 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded-lg text-3xs font-semibold"
                                                            title="Kirim pengingat restock ke Admin"
                                                        >
                                                            <Bell className="w-3 h-3 text-amber-600" />
                                                            Ingatkan
                                                        </button>
                                                    ) : null}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Desktop Table View (>= sm) */}
                        <table className="hidden lg:table w-full text-sm text-left whitespace-nowrap">
                        <thead className="table-header">
                            <tr>
                                <th className="px-6 py-3.5 font-semibold">No</th>
                                <th className="px-6 py-3.5 font-semibold">Nama Sparepart</th>
                                <th className="px-6 py-3.5 font-semibold text-right">Stok</th>
                                {isAdmin && <th className="px-6 py-3.5 font-semibold text-right">Harga Modal (HPP)</th>}
                                <th className="px-6 py-3.5 font-semibold text-right">Harga Jual</th>
                                {isAdmin && <th className="px-6 py-3.5 font-semibold text-right">Margin / Unit</th>}
                                <th className="px-6 py-3.5 font-semibold text-center">Riwayat</th>
                                <th className="px-6 py-3.5 font-semibold text-right">Aksi</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {paginatedSpareparts.length === 0 ? (
                                <tr>
                                    <td colSpan={isAdmin ? 8 : 6} className="px-6 py-12 text-center text-slate-500">
                                        Tidak ada data yang cocok dengan pencarian atau filter.
                                    </td>
                                </tr>
                            ) : (
                                paginatedSpareparts.map((s, i) => {
                                    const hpp = s.harga_beli || Math.round(s.harga * 0.7);
                                    const margin = s.harga - hpp;
                                    const marginPercent = s.harga > 0 ? Math.round((margin / s.harga) * 100) : 0;

                                    return (
                                        <tr 
                                            key={s.id} 
                                            onClick={(e) => {
                                                if (e.target.closest('button, a, input, select, textarea, label, [role="button"]')) return;
                                                handleOpenUsageHistory(s);
                                            }}
                                            className="hover:bg-blue-50/40 cursor-pointer transition-colors group"
                                        >
                                            <td className="px-6 py-4 text-slate-500">{startIndex + i + 1}</td>
                                            <td className="px-6 py-4">
                                                <p className="font-medium text-slate-900 max-w-md truncate" title={formatSparepartDisplayName(s)}>{formatSparepartDisplayName(s)}</p>
                                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                                    <p className="text-xs text-slate-500">{s.sub_kategori ? `${s.sub_kategori} · ${s.kategori}` : s.kategori}</p>
                                                    {s.lokasi_rak && (
                                                        <span className="inline-flex items-center gap-1 text-2xs text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-1.5 py-0.5 rounded-md font-semibold">
                                                            <MapPin className="w-2.5 h-2.5 shrink-0" />
                                                            {s.lokasi_rak}
                                                        </span>
                                                    )}
                                                    {s.tahun_masuk_terakhir && (
                                                        <span className="inline-flex items-center text-2xs text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-md font-medium tabular-nums">
                                                            {s.tahun_masuk_terakhir}
                                                        </span>
                                                    )}
                                                    {(s.supplier?.nama || s.distributor_nama) && (
                                                        <span className="inline-flex items-center gap-1 text-2xs text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-md font-medium">
                                                            <Building2 className="w-3 h-3 text-slate-400" />
                                                            <span>{s.supplier?.nama || s.distributor_nama}</span>
                                                        </span>
                                                    )}
                                                    {s.has_garansi_distri && (
                                                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-3xs font-bold border ${
                                                            s.tipe_garansi_distri === "Lifetime" || s.sistem_perhitungan_garansi === "lifetime"
                                                                ? "bg-blue-50 text-blue-700 border-blue-200"
                                                                : s.sistem_perhitungan_garansi === "sejak_segel_distri"
                                                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                        }`}>
                                                            {s.tipe_garansi_distri === "Lifetime" || s.sistem_perhitungan_garansi === "lifetime" ? (
                                                                <>
                                                                    <Award className="w-3 h-3 text-blue-600" />
                                                                    <span>Garansi Lifetime</span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <ShieldCheck className="w-3 h-3 text-current" />
                                                                    <span>Distri: {s.tipe_garansi_distri || "1 Thn"}</span>
                                                                </>
                                                            )}
                                                            {s.sistem_perhitungan_garansi === "sejak_segel_distri" && " (Segel)"}
                                                            {s.sistem_perhitungan_garansi === "sejak_nota_customer" && " (Nota)"}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 w-fit max-w-max ${
                                                        s.stok <= 2 
                                                        ? "bg-red-50 text-red-700 border-red-200" 
                                                        : s.stok <= 5 
                                                        ? "bg-amber-50 text-amber-700 border-amber-200" 
                                                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                    }`}>
                                                        {s.stok} unit
                                                    </span>
                                                    {isAdmin && (
                                                        <button
                                                            onClick={() => handleOpenRestock(s)}
                                                            className="p-1 hover:bg-slate-200 text-slate-500 hover:text-blue-600 rounded transition-colors"
                                                            title="Quick Restock / Tambah Stok"
                                                        >
                                                            <PackagePlus className="w-4 h-4" />
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                            {isAdmin && <td className="px-6 py-4 text-right text-slate-600 font-mono text-xs">{formatRupiah(hpp)}</td>}
                                            <td className="px-6 py-4 text-right font-medium text-slate-900 font-mono text-xs">{formatRupiah(s.harga)}</td>
                                            {isAdmin && (
                                                <td className="px-6 py-4 text-right">
                                                    <span className="font-semibold text-emerald-600 text-xs">+{formatRupiah(margin)}</span>
                                                    <span className="block text-3xs text-slate-400">({marginPercent}%)</span>
                                                </td>
                                            )}
                                            <td className="px-6 py-4 text-center">
                                                <button
                                                    onClick={() => handleOpenUsageHistory(s)}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors"
                                                    title="Lihat riwayat tiket yang menggunakan part ini"
                                                >
                                                    <History className="w-3.5 h-3.5 text-slate-500" />
                                                    <span>Audit</span>
                                                </button>
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                {isAdmin ? (
                                                    <div className="flex items-center justify-end gap-1 transition-opacity">
                                                        <button
                                                            type="button"
                                                            onClick={() => setQrModalTarget(s)}
                                                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                                                            title="Cetak Stiker Label & QR Code Part"
                                                        >
                                                            <QrCode className="w-4 h-4" />
                                                        </button>
                                                        {canManageRma && (
                                                            <Link
                                                                to={`/rma/tambah?sparepart_id=${s.id}`}
                                                                className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                                                                title="Klaim Retur Garansi Distributor (RMA)"
                                                            >
                                                                <RotateCcw className="w-4 h-4" />
                                                            </Link>
                                                        )}
                                                        <Link
                                                            to={`/sparepart/edit/${s.id}`}
                                                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                            title="Edit"
                                                        >
                                                            <Edit2 className="w-4 h-4" />
                                                        </Link>
                                                        <button
                                                            onClick={() => handleDeleteClick(s)}
                                                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                                            title="Hapus"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        {canManageRma && (
                                                            <Link
                                                                to={`/rma/tambah?sparepart_id=${s.id}`}
                                                                className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                                                                title="Klaim Retur Garansi Distributor (RMA)"
                                                            >
                                                                <RotateCcw className="w-4 h-4" />
                                                            </Link>
                                                        )}
                                                        {s.stok <= 5 ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleReminderRestock(s)}
                                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-semibold transition-all shadow-2xs hover:shadow-xs active:scale-95"
                                                                title="Kirim pengingat restock ke Admin"
                                                            >
                                                                <Bell className="w-3.5 h-3.5 text-amber-600" />
                                                                <span>Ingatkan Admin</span>
                                                            </button>
                                                        ) : (
                                                            <span className="inline-flex items-center justify-center w-[116px] text-xs text-slate-400 font-medium">Stok Aman</span>
                                                        )}
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                    </>
                )}
            </TableContainer>

            <ConfirmModal
                isOpen={!!deleteTarget}
                title="Hapus Sparepart"
                message={`Apakah Anda yakin ingin menghapus sparepart "${(deleteTarget?.brand?.nama && deleteTarget.brand.nama.toLowerCase() !== "lainnya" ? deleteTarget.brand.nama + " " : "") + deleteTarget?.nama}"?`}
                onConfirm={executeDelete}
                onCancel={() => setDeleteTarget(null)}
                confirmText="Hapus"
                isDanger={true}
            />

            {/* Quick Restock Modal */}
            {restockModalTarget && (
                <div className="modal-shell">
                    <div 
                        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs modal-backdrop" 
                        onClick={() => !submittingRestock && setRestockModalTarget(null)}
                    ></div>

                    <div className="modal-panel max-w-md z-10">
                        <div className="modal-grabber" />
                        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-white text-slate-900 border-b border-slate-200 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                                    <PackagePlus className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="font-bold text-base text-slate-900">Quick Restock / Tambah Stok</h3>
                                    <p className="text-xs text-slate-500 mt-0.5 truncate max-w-[220px]">
                                        {restockModalTarget.nama}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => setRestockModalTarget(null)}
                                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveRestock} className="p-6 space-y-4 text-xs overflow-y-auto flex-1 min-h-0 custom-scrollbar">
                            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex justify-between items-center text-xs">
                                <div>
                                    <span className="text-slate-500">Stok Saat Ini:</span>
                                    <span className="font-bold text-slate-900 ml-1.5">{restockModalTarget.stok} unit</span>
                                </div>
                                <div>
                                    <span className="text-slate-500">Harga Jual:</span>
                                    <span className="font-bold text-slate-900 ml-1.5">{formatRupiah(restockModalTarget.harga)}</span>
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                    Jumlah Unit Masuk <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="number"
                                    min="1"
                                    required
                                    value={restockQty}
                                    onChange={(e) => setRestockQty(e.target.value)}
                                    placeholder="Contoh: 10"
                                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                />
                                <p className="text-2xs text-slate-400 mt-1">
                                    Stok akhir setelah restock: <strong>{Number(restockModalTarget.stok) + (Number(restockQty) || 0)} unit</strong>
                                </p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                        Harga Beli / HPP per Unit (Rp)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={restockHPP}
                                        onChange={(e) => setRestockHPP(e.target.value)}
                                        placeholder="Contoh: 150000"
                                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                        Tanggal Pembelian
                                    </label>
                                    <input
                                        type="date"
                                        value={restockTanggal}
                                        onChange={(e) => setRestockTanggal(e.target.value)}
                                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                    />
                                </div>
                            </div>

                            <div>
                                <div className="flex items-center justify-between mb-1.5">
                                    <label className="block text-xs font-bold text-slate-700">
                                        Nama Supplier / Distributor
                                    </label>
                                    <span className="text-3xs text-slate-400">Pilih cepat:</span>
                                </div>
                                <input
                                    type="text"
                                    value={restockSupplier}
                                    onChange={(e) => setRestockSupplier(e.target.value)}
                                    placeholder="Contoh: Sentral Part Harco Mangga Dua"
                                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                />
                                <div className="flex flex-wrap gap-1.5 mt-1.5">
                                    {["Sentral Part Harco", "Gudang Sparepart Jkt", "Distributor Resmi", "Toko Komputer Lokal"].map(s => (
                                        <button
                                            key={s}
                                            type="button"
                                            onClick={() => setRestockSupplier(s)}
                                            className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-md text-3xs transition-colors"
                                        >
                                            {s}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                        No. Faktur / Nota Pembelian
                                    </label>
                                    <input
                                        type="text"
                                        value={restockFaktur}
                                        onChange={(e) => setRestockFaktur(e.target.value)}
                                        placeholder="Contoh: INV-2026/089"
                                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                        Catatan Pengadaan
                                    </label>
                                    <input
                                        type="text"
                                        value={restockNotes}
                                        onChange={(e) => setRestockNotes(e.target.value)}
                                        placeholder="Contoh: Batch baru garansi 1 tahun"
                                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center gap-2.5 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setRestockModalTarget(null)}
                                    className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl transition-colors"
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={submittingRestock}
                                    className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-50"
                                >
                                    {submittingRestock ? "Menyimpan..." : "Simpan Stok Masuk"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Item Audit Modal: Usage & Restock History Tabs */}
            {historyModalTarget && (
                <div className="modal-shell">
                    <div 
                        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs modal-backdrop" 
                        onClick={() => setHistoryModalTarget(null)}
                    ></div>

                    <div className="modal-panel max-w-2xl z-10">
                        <div className="modal-grabber" />
                        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-white text-slate-900 border-b border-slate-200 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                                    <History className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="font-bold text-base text-slate-900">Audit Jejak Suku Cadang</h3>
                                    <p className="text-xs text-slate-500 mt-0.5 truncate max-w-[280px]">
                                        {historyModalTarget.nama}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => setHistoryModalTarget(null)}
                                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Summary Bar */}
                        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                            <div>
                                <span>Stok Gudang: </span>
                                <strong className="text-slate-900 text-sm font-mono">{historyModalTarget.stok} Unit</strong>
                            </div>
                            <div>
                                <span>Total Terpakai Servis: </span>
                                <strong className="text-blue-600 text-sm font-mono">{usageHistoryData?.sparepart?.totalTerpakai || 0} Unit</strong>
                            </div>
                            <div>
                                <span>Total Frekuensi Restok: </span>
                                <strong className="text-emerald-700 text-sm font-mono">{itemRestockLogs.length} Kali</strong>
                            </div>
                        </div>

                        {historyModalTarget.has_garansi_distri && (
                            <div className="px-6 py-2.5 bg-blue-50/70 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2">
                                    <span className="font-bold text-blue-900 inline-flex items-center gap-1">
                                        <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                                        <span>Garansi Distri:</span>
                                    </span>
                                    <span className="px-2 py-0.5 rounded-md bg-white border border-blue-200 text-blue-800 font-semibold text-2xs">
                                        {historyModalTarget.tipe_garansi_distri || "1 Tahun"}
                                    </span>
                                    <span className="text-slate-500 text-2xs">
                                        {historyModalTarget.sistem_perhitungan_garansi === "lifetime" ? "(Lifetime Support / Toko Bantu Klaim)" : historyModalTarget.sistem_perhitungan_garansi === "sejak_segel_distri" ? "(Dihitung Sejak Segel Distri)" : "(Dihitung Sejak Nota End-User)"}
                                    </span>
                                </div>
                                {historyModalTarget.distributor_nama && (
                                    <div className="text-2xs text-slate-600">
                                        Distri: <strong className="text-slate-800">{historyModalTarget.distributor_nama}</strong>
                                        {historyModalTarget.distributor_kontak && ` (${historyModalTarget.distributor_kontak})`}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Sub-tabs */}
                        <div className="flex border-b border-slate-200 bg-white px-6">
                            <button
                                type="button"
                                onClick={() => setHistoryTab("usage")}
                                className={`py-3 px-4 text-xs font-bold border-b-2 transition-all ${
                                    historyTab === "usage"
                                        ? "border-blue-600 text-blue-600"
                                        : "border-transparent text-slate-500 hover:text-slate-800"
                                }`}
                            >
                                Pemakaian di Tiket Servis ({usageHistoryData?.history?.length || 0})
                            </button>
                            <button
                                type="button"
                                onClick={() => setHistoryTab("restock")}
                                className={`py-3 px-4 text-xs font-bold border-b-2 transition-all ${
                                    historyTab === "restock"
                                        ? "border-blue-600 text-blue-600"
                                        : "border-transparent text-slate-500 hover:text-slate-800"
                                }`}
                            >
                                Riwayat Pembelian & Restok ({itemRestockLogs.length})
                            </button>
                        </div>

                        <div className="p-6 overflow-y-auto space-y-3 flex-1 text-xs custom-scrollbar">
                            {loadingHistory ? (
                                <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-600 mb-3"></div>
                                    <p className="text-xs">Memuat rekam data...</p>
                                </div>
                            ) : historyTab === "usage" ? (
                                !usageHistoryData?.history || usageHistoryData.history.length === 0 ? (
                                    <div className="text-center py-12 px-4">
                                        <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400 mb-2">
                                            <Wrench className="w-6 h-6" />
                                        </div>
                                        <h4 className="text-sm font-semibold text-slate-800">Belum Pernah Digunakan</h4>
                                        <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                                            Sparepart ini belum tercatat digunakan pada tiket servis manapun.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-2.5">
                                        {usageHistoryData.history.map((h, idx) => (
                                            <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3 hover:bg-slate-100/70 transition-colors">
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-mono font-bold text-slate-900 text-xs">{h.nomor_tiket}</span>
                                                        <span className="px-2 py-0.5 rounded-full text-3xs font-semibold bg-white border border-slate-200 text-slate-700">
                                                            {h.status_tiket}
                                                        </span>
                                                    </div>
                                                    <p className="text-slate-600 mt-1">
                                                        {h.perangkat} — Pemilik: <strong className="text-slate-800">{h.customer}</strong>
                                                    </p>
                                                    <p className="text-2xs text-slate-400 mt-0.5">
                                                        Teknisi: {h.teknisi} &bull; {new Date(h.tanggal).toLocaleDateString("id-ID", { day: 'numeric', month: 'short', year: 'numeric' })}
                                                    </p>
                                                </div>

                                                <div className="text-right shrink-0">
                                                    <span className="inline-block px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg font-bold text-xs">
                                                        Dipakai: {h.jumlah} Unit
                                                    </span>
                                                    <Link
                                                        to={`/tiket-servis/${h.tiket_id}`}
                                                        className="block text-2xs text-blue-600 hover:text-blue-800 font-semibold mt-1"
                                                    >
                                                        Buka Tiket &rarr;
                                                    </Link>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )
                            ) : (
                                itemRestockLogs.length === 0 ? (
                                    <div className="text-center py-12 px-4">
                                        <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400 mb-2">
                                            <PackagePlus className="w-6 h-6" />
                                        </div>
                                        <h4 className="text-sm font-semibold text-slate-800">Belum Ada Riwayat Restok Khusus</h4>
                                        <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                                            Stok awal dimasukkan saat registrasi pertama atau sebelum sistem log pengadaan diaktifkan.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-2.5">
                                        {itemRestockLogs.map((log) => (
                                            <div key={log.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100/70 transition-colors">
                                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                                                            +{log.jumlah_masuk} Unit Masuk
                                                        </span>
                                                        <span className="font-semibold text-slate-800">
                                                            {formatRupiah(log.harga_beli_pcs)} / unit
                                                        </span>
                                                    </div>
                                                    <span className="text-2xs text-slate-500">
                                                        {new Date(log.tanggal_beli || log.created_at).toLocaleDateString("id-ID", { day: 'numeric', month: 'short', year: 'numeric' })}
                                                    </span>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-2xs text-slate-600 mt-2 pt-2 border-t border-slate-200/60">
                                                    <div>
                                                        <span className="text-slate-400">Supplier:</span> <strong className="text-slate-700">{log.supplier_nama || "Supplier Umum"}</strong>
                                                    </div>
                                                    <div>
                                                        <span className="text-slate-400">No. Faktur:</span> <strong className="text-slate-700 font-mono">{log.nomor_faktur || "-"}</strong>
                                                    </div>
                                                    <div>
                                                        <span className="text-slate-400">Admin Penginput:</span> <strong className="text-slate-700">{log.user_nama || "Admin"}</strong>
                                                    </div>
                                                    <div>
                                                        <span className="text-slate-400">Total Pengeluaran:</span> <strong className="text-slate-900">{formatRupiah(log.harga_beli_pcs * log.jumlah_masuk)}</strong>
                                                    </div>
                                                </div>
                                                {log.catatan && (
                                                    <p className="mt-2 text-2xs text-slate-500 italic bg-white p-2 rounded-lg border border-slate-200/80">
                                                        Catatan: {log.catatan}
                                                    </p>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Global Restock Procurement Audit Modal */}
            {isGlobalRestockModalOpen && (
                <div className="modal-shell">
                    <div 
                        className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity" 
                        onClick={() => setIsGlobalRestockModalOpen(false)}
                    ></div>

                    <div className="modal-panel max-w-5xl z-10">
                        <div className="modal-grabber" />
                        {/* Modal Header */}
                        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-white text-slate-900 flex items-center justify-between border-b border-slate-200 gap-2">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center border border-blue-100 text-blue-600">
                                    <History className="w-5 h-5" />
                                </div>
                                <div>
                                    <h3 className="font-bold text-base text-slate-900">Log Audit Pengadaan & Restok Gudang</h3>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Rekapitulasi riwayat pembelian suku cadang dari distributor & supplier
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handleExportRestockExcel}
                                    disabled={loadingGlobalRestock || filteredGlobalRestockLogs.length === 0}
                                    className="flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer disabled:cursor-not-allowed"
                                    title="Unduh rekap pengadaan sebagai file Excel (.xlsx)"
                                >
                                    <Download className="w-4 h-4" />
                                    <span className="hidden sm:inline">Export Excel</span>
                                </button>
                                <button
                                    onClick={() => setIsGlobalRestockModalOpen(false)}
                                    className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        {/* KPI Summary Cards */}
                        <div className="px-6 py-3.5 bg-slate-50/80 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between">
                                <div>
                                    <p className="text-2xs font-semibold text-slate-400 uppercase tracking-wider">Total Transaksi</p>
                                    <p className="text-base font-bold text-slate-900 mt-0.5">{totalRestockEntries} <span className="text-xs font-normal text-slate-500">entri</span></p>
                                </div>
                                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                                    <History className="w-4 h-4" />
                                </div>
                            </div>

                            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between">
                                <div>
                                    <p className="text-2xs font-semibold text-slate-400 uppercase tracking-wider">Total Unit Masuk</p>
                                    <p className="text-base font-bold text-emerald-700 mt-0.5">+{totalRestockUnits} <span className="text-xs font-normal text-slate-500">pcs</span></p>
                                </div>
                                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                                    <PackagePlus className="w-4 h-4" />
                                </div>
                            </div>

                            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between">
                                <div>
                                    <p className="text-2xs font-semibold text-slate-400 uppercase tracking-wider">Total Nilai Pembelian</p>
                                    <p className="text-base font-bold text-slate-900 mt-0.5">{formatRupiah(totalRestockSpend)}</p>
                                </div>
                                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                                    <DollarSign className="w-4 h-4" />
                                </div>
                            </div>
                        </div>

                        {/* Search & Advanced Filters Bar */}
                        <div className="p-4 bg-white border-b border-slate-200 space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                                {/* Search Filter */}
                                <div className="relative">
                                    <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                                    <input
                                        type="text"
                                        value={globalRestockSearch}
                                        onChange={(e) => setGlobalRestockSearch(e.target.value)}
                                        placeholder="Cari sparepart, faktur..."
                                        className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:bg-white outline-none"
                                    />
                                </div>

                                {/* Supplier Filter */}
                                <div className="relative">
                                    <Building2 className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400 pointer-events-none" />
                                    <select
                                        value={globalRestockSupplier}
                                        onChange={(e) => setGlobalRestockSupplier(e.target.value)}
                                        className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:bg-white outline-none"
                                    >
                                        <option value="all">Semua Supplier ({uniqueSuppliers.length})</option>
                                        {uniqueSuppliers.map((supp) => (
                                            <option key={supp} value={supp}>{supp}</option>
                                        ))}
                                    </select>
                                </div>

                                {/* Date Range: Start */}
                                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-500 focus-within:bg-white">
                                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span className="text-3xs uppercase font-bold text-slate-400 shrink-0">Dari:</span>
                                    <input
                                        type="date"
                                        value={globalRestockStartDate}
                                        onChange={(e) => setGlobalRestockStartDate(e.target.value)}
                                        className="w-full bg-transparent text-xs text-slate-700 outline-none"
                                    />
                                </div>

                                {/* Date Range: End */}
                                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-500 focus-within:bg-white">
                                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span className="text-3xs uppercase font-bold text-slate-400 shrink-0">Sampai:</span>
                                    <input
                                        type="date"
                                        value={globalRestockEndDate}
                                        onChange={(e) => setGlobalRestockEndDate(e.target.value)}
                                        className="w-full bg-transparent text-xs text-slate-700 outline-none"
                                    />
                                </div>
                            </div>

                            {/* Migration Toggle & Active Filter Chips / Reset */}
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1.5 border-t border-slate-100">
                                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={globalRestockIncludeMigration}
                                        onChange={(e) => setGlobalRestockIncludeMigration(e.target.checked)}
                                        className="w-3.5 h-3.5 rounded accent-blue-600 cursor-pointer"
                                    />
                                    <span className="text-2xs font-semibold text-slate-600">
                                        Sertakan saldo awal migrasi Excel (`MIG-*`)
                                    </span>
                                </label>
                                <div className="flex items-center gap-3">
                                    <span className="text-2xs">
                                        Menampilkan <strong>{filteredGlobalRestockLogs.length.toLocaleString("id-ID")}</strong> dari {globalRestockLogs.length.toLocaleString("id-ID")} entri
                                    </span>
                                    {(globalRestockSearch || globalRestockSupplier !== "all" || globalRestockStartDate || globalRestockEndDate) && (
                                        <button
                                            onClick={() => {
                                                setGlobalRestockSearch("");
                                                setGlobalRestockSupplier("all");
                                                setGlobalRestockStartDate("");
                                                setGlobalRestockEndDate("");
                                            }}
                                            className="text-2xs font-bold text-red-600 hover:text-red-700 hover:underline cursor-pointer"
                                        >
                                            Reset Filter
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Table / List */}
                        <div className="p-4 sm:p-6 overflow-y-auto flex-1 text-xs custom-scrollbar">
                            {loadingGlobalRestock ? (
                                <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mb-3"></div>
                                    <p className="text-xs">Memuat rekap audit pengadaan...</p>
                                </div>
                            ) : globalRestockLogs.length === 0 ? (
                                <div className="text-center py-16">
                                    <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400 mb-3">
                                        <PackagePlus className="w-7 h-7" />
                                    </div>
                                    <h4 className="text-sm font-bold text-slate-800">Belum Ada Catatan Restok</h4>
                                    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                                        Saat Anda melakukan Restok pada suku cadang atau menambahkan barang dengan stok awal, seluruh riwayat transaksi pengadaan akan tercatat otomatis di sini.
                                    </p>
                                </div>
                            ) : filteredGlobalRestockLogs.length === 0 ? (
                                <div className="text-center py-16">
                                    <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400 mb-2">
                                        <Search className="w-6 h-6" />
                                    </div>
                                    <h4 className="text-sm font-bold text-slate-800">Tidak Ada Data yang Cocok</h4>
                                    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                                        Tidak ditemukan transaksi pengadaan yang sesuai dengan kriteria filter saat ini.
                                    </p>
                                    <button
                                        onClick={() => {
                                            setGlobalRestockSearch("");
                                            setGlobalRestockSupplier("all");
                                            setGlobalRestockStartDate("");
                                            setGlobalRestockEndDate("");
                                        }}
                                        className="mt-3 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                                    >
                                        Hapus Filter
                                    </button>
                                </div>
                            ) : (
                                <div className="overflow-x-auto overflow-y-auto max-h-[480px] custom-scrollbar border border-slate-200 rounded-xl">
                                    <table className="w-full text-left whitespace-nowrap">
                                        <thead className="sticky top-0 bg-slate-50 z-10 shadow-[0_1px_0_0_#e2e8f0]">
                                            <tr className="border-b border-slate-200 text-slate-600 font-bold text-2xs uppercase tracking-wider">
                                                <th className="py-3 px-3.5">Tanggal</th>
                                                <th className="py-3 px-3.5">No. Faktur</th>
                                                <th className="py-3 px-3.5">Nama Suku Cadang</th>
                                                <th className="py-3 px-3.5">Supplier</th>
                                                <th className="py-3 px-3.5 text-center">Qty Masuk</th>
                                                <th className="py-3 px-3.5 text-right">HPP Satuan</th>
                                                <th className="py-3 px-3.5 text-right">Total Pengeluaran</th>
                                                <th className="py-3 px-3.5">Admin & Catatan</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 text-xs">
                                            {paginatedGlobalRestockLogs.map(log => (
                                                <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                                                    <td className="py-3 px-3.5 text-slate-600 font-medium">
                                                        {new Date(log.tanggal_beli || log.created_at).toLocaleDateString("id-ID", { day: 'numeric', month: 'short', year: 'numeric' })}
                                                    </td>
                                                    <td className="py-3 px-3.5 font-mono text-slate-700">
                                                        {log.nomor_faktur ? (
                                                            <span className="bg-slate-100 px-2 py-0.5 rounded border border-slate-200 font-semibold text-2xs">
                                                                {log.nomor_faktur}
                                                            </span>
                                                        ) : (
                                                            <span className="text-slate-400 italic">-</span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-3.5">
                                                        <div className="font-bold text-slate-900">{log.sparepart?.nama || "Sparepart"}</div>
                                                        <span className="text-3xs text-slate-400">{log.sparepart?.brand?.nama || log.sparepart?.kategori}</span>
                                                    </td>
                                                    <td className="py-3 px-3.5 text-slate-700 font-medium">
                                                        <span className="inline-flex items-center gap-1 bg-slate-100 px-2.5 py-0.5 rounded-full text-2xs border border-slate-200">
                                                            <Building2 className="w-3 h-3 text-slate-500" />
                                                            {log.supplier_nama || "Distributor Umum"}
                                                        </span>
                                                    </td>
                                                    <td className="py-3 px-3.5 text-center">
                                                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-block">
                                                            +{log.jumlah_masuk}
                                                        </span>
                                                    </td>
                                                    <td className="py-3 px-3.5 text-right font-mono text-slate-700">
                                                        {formatRupiah(log.harga_beli_pcs)}
                                                    </td>
                                                    <td className="py-3 px-3.5 text-right font-mono font-bold text-slate-900">
                                                        {formatRupiah(log.harga_beli_pcs * log.jumlah_masuk)}
                                                    </td>
                                                    <td className="py-3 px-3.5 text-slate-500 max-w-[200px]">
                                                        <span className="font-semibold text-slate-700">{log.user_nama || "Admin"}</span>
                                                        {log.catatan && (
                                                            <p className="text-3xs text-slate-400 italic truncate" title={log.catatan}>
                                                                {log.catatan}
                                                            </p>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                        <tfoot className="bg-slate-100/90 font-bold text-slate-800 border-t-2 border-slate-200 sticky bottom-0 z-10">
                                            <tr>
                                                <td colSpan={4} className="py-2.5 px-3.5 text-right uppercase tracking-wider text-2xs">
                                                    Total Terfilter ({filteredGlobalRestockLogs.length} transaksi):
                                                </td>
                                                <td className="py-2.5 px-3.5 text-center text-emerald-700 font-mono text-xs">
                                                    +{totalRestockUnits}
                                                </td>
                                                <td className="py-2.5 px-3.5"></td>
                                                <td className="py-2.5 px-3.5 text-right text-slate-900 font-mono text-xs">
                                                    {formatRupiah(totalRestockSpend)}
                                                </td>
                                                <td className="py-2.5 px-3.5"></td>
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>
                            )}
                            {filteredGlobalRestockLogs.length > GLOBAL_RESTOCK_PAGE_SIZE && (
                                <div className="flex items-center justify-between gap-2 pt-3 text-xs text-slate-600">
                                    <span>
                                        Halaman <strong>{globalRestockPage}</strong> dari <strong>{globalRestockTotalPages}</strong> ({filteredGlobalRestockLogs.length.toLocaleString("id-ID")} transaksi)
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            disabled={globalRestockPage <= 1}
                                            onClick={() => setGlobalRestockPage(p => Math.max(1, p - 1))}
                                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer inline-flex items-center gap-1"
                                        >
                                            <ChevronLeft className="w-3.5 h-3.5" />
                                            <span>Sebelumnya</span>
                                        </button>
                                        <button
                                            type="button"
                                            disabled={globalRestockPage >= globalRestockTotalPages}
                                            onClick={() => setGlobalRestockPage(p => Math.min(globalRestockTotalPages, p + 1))}
                                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer inline-flex items-center gap-1"
                                        >
                                            <span>Berikutnya</span>
                                            <ChevronRight className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Restock Manifest Modal */}
            <RestockManifestModal
                isOpen={isRestockManifestOpen}
                onClose={() => setIsRestockManifestOpen(false)}
            />

            {/* QR Stock Opname Modal */}
            <StockOpnameModal
                isOpen={isOpnameModalOpen}
                onClose={() => setIsOpnameModalOpen(false)}
                onSuccess={fetchSpareparts}
            />

            {/* Sparepart Label & QR Code Printing Modal */}
            <SparepartQrModal
                isOpen={!!qrModalTarget}
                onClose={() => setQrModalTarget(null)}
                sparepart={qrModalTarget}
            />

            {/* In-Browser Camera Barcode Scanner Modal */}
            <CameraScannerModal
                isOpen={isScannerOpen}
                onClose={() => setIsScannerOpen(false)}
                onScan={handleScanSuccess}
                title="Pindai Barcode / QR Sparepart"
                subtitle="Arahkan kamera ke stiker barcode fisik sparepart atau label rak gudang"
            />
        </div>
    );
}
