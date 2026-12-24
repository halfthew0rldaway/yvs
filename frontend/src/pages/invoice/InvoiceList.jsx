import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../../services/api";
import { Plus, FileText, Search, Printer, CheckCircle, TrendingUp, Wrench, User, X, Download, BarChart3, ChevronDown, ChevronUp } from "lucide-react";
import TableContainer from "../../components/common/TableContainer";
import Pagination from "../../components/common/Pagination";
import TableEmptyState from "../../components/common/TableEmptyState";
import TableLoadingState from "../../components/common/TableLoadingState";
import { DocumentPrintService } from "../../services/documentPrintService";
import { useAuth } from "../../hooks/useAuth";
import FilterPopover from "../../components/FilterPopover";
import PageHeader from "../../components/common/PageHeader";
import { loadPersistedFilters, savePersistedFilters, subscribeFilterReset } from "../../utils/filterPersistence";

function formatRupiah(num) {
    return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(num || 0);
}

export default function InvoiceList() {
    const { hasPermission } = useAuth();
    const canReport = hasPermission("invoices.report");
    const canManage = hasPermission("invoices.manage");
    const navigate = useNavigate();
    const persistedFilters = loadPersistedFilters("invoice", { startDate: "", endDate: "", tipe: "all" });
    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState("");
    const [startDate, setStartDate] = useState(() => persistedFilters.startDate);
    const [endDate, setEndDate] = useState(() => persistedFilters.endDate);
    const [tipeFilter, setTipeFilter] = useState(() => persistedFilters.tipe || "all");
    const [isFilterOpen, setIsFilterOpen] = useState(false);

    useEffect(() => {
        savePersistedFilters("invoice", { startDate, endDate, tipe: tipeFilter });
    }, [startDate, endDate, tipeFilter]);

    useEffect(() => subscribeFilterReset(() => {
        setStartDate("");
        setEndDate("");
        setTipeFilter("all");
    }), []);
    const [reportData, setReportData] = useState(null);
    const [isReportModalOpen, setIsReportModalOpen] = useState(false);
    const [showPnlPanel, setShowPnlPanel] = useState(false);

    function handleExportPnlCsv() {
        if (!reportData) return;
        const rows = [
            ["RINGKASAN LABA RUGI (P&L) YANGVERSA COMPUTER"],
            ["Periode", `${startDate || "Awal"} s/d ${endDate || "Sekarang"}`],
            ["Total Omzet", reportData.summary?.totalPendapatan || 0],
            ["Omzet Servis", reportData.summary?.pendapatanServis || 0],
            ["Omzet Retail POS", reportData.summary?.pendapatanRetail || 0],
            ["Total Diskon", reportData.summary?.totalDiskon || 0],
            ...(reportData.summary?.totalModal !== undefined ? [
                ["Total Modal (HPP)", reportData.summary.totalModal],
                ["Laba Kotor", reportData.summary.labaKotor],
                ["Margin (%)", `${reportData.summary.marginPersen || 0}%`],
            ] : []),
            [],
            ["TOP ITEM & JASA TERLARIS"],
            ["Nama Item", "Kategori", "Qty", "Omzet", ...(reportData.summary?.totalModal !== undefined ? ["HPP", "Laba"] : [])],
            ...(reportData.topItems || []).map((it) => [
                it.nama_item, it.kategori, it.qty, it.omset,
                ...(reportData.summary?.totalModal !== undefined ? [it.modal || 0, it.laba || 0] : [])
            ]),
        ];
        const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Laporan_PnL_YVS_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    // Standardized Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [totalPages, setTotalPages] = useState(1);

    useEffect(() => {
        if (canReport) fetchReportSummary();
        else setReportData(null);
    }, [startDate, endDate, canReport]);

    useEffect(() => {
        fetchInvoices();
    }, [currentPage, pageSize, startDate, endDate, tipeFilter]);

    async function fetchReportSummary() {
        try {
            const params = {};
            if (startDate) params.startDate = startDate;
            if (endDate) params.endDate = endDate;

            const res = await api.get("/invoice/report", { params });
            setReportData(res.data);
        } catch (err) {
            console.error(err);
        }
    }

    async function fetchInvoices(targetSearch = searchQuery, page = currentPage) {
        setLoading(true);
        try {
            const params = {
                page,
                limit: pageSize,
            };
            if (startDate) params.startDate = startDate;
            if (endDate) params.endDate = endDate;
            if (tipeFilter && tipeFilter !== "all") params.tipe = tipeFilter;
            if (targetSearch.trim()) params.search = targetSearch.trim();

            const res = await api.get("/invoice", { params });
            if (res.data && res.data.pagination) {
                setInvoices(res.data.data);
                setTotalItems(res.data.pagination.total);
                setTotalPages(res.data.pagination.totalPages);
            } else if (Array.isArray(res.data)) {
                let filtered = res.data;
                if (targetSearch.trim()) {
                    const q = targetSearch.toLowerCase();
                    filtered = filtered.filter(inv => 
                        inv.tiket?.nomor_tiket?.toLowerCase().includes(q) ||
                        inv.tiket?.perangkat?.customer?.nama?.toLowerCase().includes(q)
                    );
                }
                setTotalItems(filtered.length);
                setTotalPages(Math.ceil(filtered.length / pageSize) || 1);
                const start = (page - 1) * pageSize;
                setInvoices(filtered.slice(start, start + pageSize));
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
        fetchInvoices(searchQuery, 1);
    }

    function handleResetFilter() {
        const onlySearchActive = Boolean(searchQuery) && !startDate && !endDate && tipeFilter === "all" && currentPage === 1;
        setStartDate("");
        setEndDate("");
        setTipeFilter("all");
        setSearchQuery("");
        setCurrentPage(1);
        if (onlySearchActive) {
            fetchInvoices("", 1);
        }
    }

    function handlePrintReport() {
        DocumentPrintService.printOrShareDocument("printable-invoice-report", {
            filename: `Laporan-Omset-${startDate || 'all'}-${endDate || 'all'}.pdf`,
            title: "Laporan Omset & Faktur - Yangversa Computer"
        });
    }

    function handleDownloadReportPdf() {
        DocumentPrintService.downloadPdf("printable-invoice-report", `Laporan-Omset-${startDate || 'all'}-${endDate || 'all'}.pdf`);
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <PageHeader
                icon={FileText}
                title="Data & Laporan Invoice"
                subtitle="Rekapitulasi transaksi, pendapatan periodik, dan performa servis"
                actions={(canReport || canManage) && (
                    <>
                        {canReport && (
                            <button
                                type="button"
                                onClick={() => setIsReportModalOpen(true)}
                                className="h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors shadow-xs cursor-pointer"
                            >
                                <FileText className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                                <span>Rekap Laporan</span>
                            </button>
                        )}
                        {canManage && (
                            <Link
                                to="/invoice/tambah"
                                className="h-9 inline-flex items-center justify-center gap-1.5 px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors shadow-xs"
                            >
                                <Plus className="w-4 h-4 shrink-0" />
                                <span>Buat Invoice</span>
                            </Link>
                        )}
                    </>
                )}
            />

            {/* Quick KPI Summary Cards */}
            {reportData && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                        <div className="flex items-center justify-between text-slate-500 mb-2">
                            <span className="text-xs font-semibold uppercase tracking-wider">Total Omset</span>
                            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                                Rp
                            </div>
                        </div>
                        <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{formatRupiah(reportData.summary.totalPendapatan)}</h3>
                        <p className="text-xs text-slate-500 mt-1">
                            {reportData.summary.totalInvoices} nota
                            {reportData.summary.jumlahTransaksiRetail > 0
                                ? ` (${reportData.summary.jumlahTransaksiServis || 0} servis · ${reportData.summary.jumlahTransaksiRetail} retail)`
                                : " tercatat"}
                        </p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                        <div className="flex items-center justify-between text-slate-500 mb-2">
                            <span className="text-xs font-semibold uppercase tracking-wider">Pendapatan Jasa</span>
                            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                                <TrendingUp className="w-4 h-4" />
                            </div>
                        </div>
                        <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{formatRupiah(reportData.summary.totalJasa)}</h3>
                        <p className="text-xs text-emerald-600 font-medium mt-1">Laba murni pengerjaan</p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                        <div className="flex items-center justify-between text-slate-500 mb-2">
                            <span className="text-xs font-semibold uppercase tracking-wider">Penjualan Part</span>
                            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                                <Wrench className="w-4 h-4" />
                            </div>
                        </div>
                        <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{formatRupiah(reportData.summary.totalSparepart)}</h3>
                        <p className="text-xs text-slate-500 mt-1">Komponen & sparepart</p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                        <div className="flex items-center justify-between text-slate-500 mb-2">
                            <span className="text-xs font-semibold uppercase tracking-wider">Tiket Servis Selesai</span>
                            <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
                                <CheckCircle className="w-4 h-4" />
                            </div>
                        </div>
                        <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{reportData.summary.tiketSelesai} Unit</h3>
                        <p className="text-xs text-slate-500 mt-1">Dari {reportData.summary.totalTiketMasuk} tiket masuk</p>
                    </div>
                </div>
            )}

            {/* Executive P&L & Margin Analytics Panel */}
            {reportData && (reportData.summary?.totalModal !== undefined || (reportData.metodePembayaranSummary || []).length > 0) && (
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
                    <button
                        type="button"
                        onClick={() => setShowPnlPanel((v) => !v)}
                        className="w-full px-4 sm:px-5 py-3 bg-slate-50/80 hover:bg-slate-100/70 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                    >
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                                <BarChart3 className="w-4 h-4" />
                            </div>
                            <div>
                                <p className="text-xs sm:text-sm font-bold text-slate-900">Analitik Laba Rugi (P&amp;L), Margin &amp; Top Produk</p>
                                <p className="text-2xs text-slate-500">
                                    {reportData.summary?.totalModal !== undefined
                                        ? `Laba Kotor: ${formatRupiah(reportData.summary.labaKotor)} (Margin ${reportData.summary.marginPersen || 0}%) · HPP: ${formatRupiah(reportData.summary.totalModal)}`
                                        : `Rekap metode pembayaran & performa transaksi periode aktif`}
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <span
                                onClick={(e) => { e.stopPropagation(); handleExportPnlCsv(); }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-2xs font-bold cursor-pointer"
                            >
                                <Download className="w-3 h-3" />
                                <span>Export CSV</span>
                            </span>
                            {showPnlPanel ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
                        </div>
                    </button>

                    {showPnlPanel && (
                        <div className="p-4 sm:p-5 border-t border-slate-100 space-y-4">
                            {reportData.summary?.totalModal !== undefined && (
                                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                                    <div className="min-w-0 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                                        <p className="text-2xs font-bold text-emerald-700 uppercase truncate">Laba Kotor</p>
                                        <p className="text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-900 mt-0.5 truncate">{formatRupiah(reportData.summary.labaKotor)}</p>
                                        <p className="text-2xs text-emerald-700 mt-0.5 truncate">Margin {reportData.summary.marginPersen || 0}%</p>
                                    </div>
                                    <div className="min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                                        <p className="text-2xs font-bold text-slate-500 uppercase truncate">Total Modal (HPP)</p>
                                        <p className="text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5 truncate">{formatRupiah(reportData.summary.totalModal)}</p>
                                        <p className="text-2xs text-slate-500 mt-0.5 truncate">Akumulasi modal</p>
                                    </div>
                                    <div className="min-w-0 p-3.5 rounded-xl bg-blue-50/60 border border-blue-200/80">
                                        <p className="text-2xs font-bold text-blue-700 uppercase truncate">Servis vs Retail</p>
                                        <p className="text-xs font-mono font-bold tabular-nums text-blue-900 mt-1 truncate">Servis: {formatRupiah(reportData.summary.pendapatanServis)}</p>
                                        <p className="text-xs font-mono font-bold tabular-nums text-emerald-800 truncate">Retail: {formatRupiah(reportData.summary.pendapatanRetail)}</p>
                                    </div>
                                    <div className="min-w-0 p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/80">
                                        <p className="text-2xs font-bold text-amber-700 uppercase truncate">Apresiasi / Diskon</p>
                                        <p className="text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums text-amber-900 mt-0.5 truncate">{formatRupiah(reportData.summary.totalDiskon || 0)}</p>
                                        <p className="text-2xs text-amber-700 mt-0.5 truncate">Promo &amp; potongan</p>
                                    </div>
                                </div>
                            )}

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {/* Payment Method Mix */}
                                <div className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-2">
                                    <p className="text-xs font-bold text-slate-800 uppercase tracking-wider">Komposisi Metode Pembayaran</p>
                                    <div className="space-y-1.5">
                                        {(reportData.metodePembayaranSummary || []).slice(0, 6).map((m) => (
                                            <div key={m.metode} className="flex items-center justify-between gap-2 text-xs bg-white px-3 py-2 rounded-lg border border-slate-100">
                                                <span className="font-semibold text-slate-800 truncate">{m.metode} <span className="text-slate-400 font-normal">({m.jumlah}x)</span></span>
                                                <span className="font-mono font-bold text-slate-900 shrink-0">{formatRupiah(m.total)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Top Items */}
                                <div className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-2">
                                    <p className="text-xs font-bold text-slate-800 uppercase tracking-wider">Top 5 Produk &amp; Jasa Terlaris</p>
                                    <div className="space-y-1.5">
                                        {(reportData.topItems || []).slice(0, 5).map((it, idx) => (
                                            <div key={idx} className="flex items-center justify-between gap-2 text-xs bg-white px-3 py-2 rounded-lg border border-slate-100">
                                                <div className="min-w-0">
                                                    <p className="font-semibold text-slate-800 truncate">{it.nama_item}</p>
                                                    <p className="text-3xs text-slate-500">{it.qty}x terjual · {it.kategori}</p>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <p className="font-mono font-bold text-slate-900">{formatRupiah(it.omset)}</p>
                                                    {it.laba !== undefined && (
                                                        <p className="text-3xs font-mono text-emerald-600 font-semibold">Laba {formatRupiah(it.laba)}</p>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Compact Single-Row Toolbar + Floating Date Filter Popover */}
            <div className="bg-white p-3 sm:p-3.5 rounded-2xl shadow-2xs border border-slate-200/90 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                    <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                        <input
                            type="text"
                            placeholder="Cari berdasarkan No Tiket atau Nama Customer..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Escape") {
                                    setSearchQuery("");
                                    setCurrentPage(1);
                                    fetchInvoices("", startDate, endDate, 1);
                                }
                            }}
                            className="w-full h-10 pl-10 pr-9 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:bg-white outline-none transition-all text-xs sm:text-sm"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchQuery("");
                                    setCurrentPage(1);
                                    fetchInvoices("", startDate, endDate, 1);
                                }}
                                className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded-md transition-colors cursor-pointer"
                                title="Hapus pencarian (Esc)"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </form>

                    <div className="flex items-center gap-2 shrink-0 justify-end">
                        <FilterPopover
                            isOpen={isFilterOpen}
                            onToggle={() => setIsFilterOpen((v) => !v)}
                            onClose={() => setIsFilterOpen(false)}
                            activeCount={(startDate ? 1 : 0) + (endDate ? 1 : 0) + (tipeFilter !== "all" ? 1 : 0)}
                            onReset={handleResetFilter}
                            title="Filter Invoice & POS"
                            subtitle="Saring berdasarkan tipe transaksi dan rentang tanggal"
                            panelClassName="sm:w-[400px]"
                            triggerLabel="Filter"
                        >
                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <label className="text-2xs font-bold text-slate-500 uppercase tracking-wider block">Tipe Transaksi</label>
                                    <div className="grid grid-cols-3 gap-1.5">
                                        {[
                                            { key: "all", label: "Semua" },
                                            { key: "servis", label: "Servis" },
                                            { key: "retail", label: "Retail POS" },
                                        ].map((opt) => (
                                            <button
                                                key={opt.key}
                                                type="button"
                                                onClick={() => {
                                                    setTipeFilter(opt.key);
                                                    setCurrentPage(1);
                                                }}
                                                className={`h-8 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                                                    tipeFilter === opt.key
                                                        ? "bg-blue-600 text-white border-blue-600"
                                                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <label className="text-2xs font-bold text-slate-500 uppercase tracking-wider block">Dari Tanggal</label>
                                    <input
                                        type="date"
                                        value={startDate}
                                        onChange={(e) => {
                                            setStartDate(e.target.value);
                                            setCurrentPage(1);
                                        }}
                                        className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-2xs font-bold text-slate-500 uppercase tracking-wider block">Sampai Tanggal</label>
                                    <input
                                        type="date"
                                        value={endDate}
                                        onChange={(e) => {
                                            setEndDate(e.target.value);
                                            setCurrentPage(1);
                                        }}
                                        className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
                                    />
                                </div>
                                </div>
                            </div>
                        </FilterPopover>
                    </div>
                </div>

                {(startDate || endDate || tipeFilter !== "all") && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 text-xs">
                        <span className="text-2xs font-semibold text-slate-400 uppercase tracking-wider mr-1">Aktif:</span>
                        {tipeFilter !== "all" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold text-2xs">
                                <span>Tipe: {tipeFilter === "retail" ? "Retail POS" : "Servis"}</span>
                                <button type="button" onClick={() => { setTipeFilter("all"); setCurrentPage(1); }} className="hover:text-indigo-900 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        {startDate && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-2xs">
                                <span>Dari: {startDate}</span>
                                <button type="button" onClick={() => { setStartDate(""); setCurrentPage(1); }} className="hover:text-blue-900 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        {endDate && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-2xs">
                                <span>Sampai: {endDate}</span>
                                <button type="button" onClick={() => { setEndDate(""); setCurrentPage(1); }} className="hover:text-blue-900 cursor-pointer">
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={handleResetFilter}
                            className="ml-auto px-2 py-1 rounded-lg text-2xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                            Reset semua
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
                        pageSize={pageSize}
                        onPageChange={(p) => setCurrentPage(p)}
                        onPageSizeChange={(size) => {
                            setPageSize(size);
                            setCurrentPage(1);
                        }}
                        unitLabel="invoice"
                        disabled={loading}
                    />
                }
            >
                {loading ? (
                    <TableLoadingState message="Memuat daftar transaksi invoice..." />
                ) : invoices.length === 0 ? (
                    <TableEmptyState
                        icon={FileText}
                        title="Invoice Tidak Ditemukan"
                        description={
                            searchQuery || startDate || endDate
                                ? "Tidak ada invoice yang sesuai dengan rentang tanggal atau kata kunci pencarian."
                                : "Belum ada transaksi invoice yang tercatat di sistem bengkel."
                        }
                        actionLabel={
                            searchQuery || startDate || endDate
                                ? "Reset Filter"
                                : canManage
                                    ? "Buat Invoice Pertama"
                                    : undefined
                        }
                        onAction={
                            searchQuery || startDate || endDate
                                ? handleResetFilter
                                : canManage
                                    ? () => navigate("/invoice/tambah")
                                    : undefined
                        }
                    />
                ) : (
                    <>
                        {/* Mobile Card View (< sm) */}
                        <div className="lg:hidden divide-y divide-slate-100">
                            {invoices.map((inv) => (
                                <div
                                    key={inv.id}
                                    onClick={(e) => {
                                        if (e.target.closest('button, a, input, select, textarea, label, [role="button"]')) return;
                                        navigate(`/invoice/${inv.id}`);
                                    }}
                                    className="p-3.5 active:bg-blue-50/60 transition-colors cursor-pointer mobile-card-row tap-press"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <p className="font-mono font-bold text-xs text-slate-700 truncate">
                                                    {inv.tiket?.nomor_tiket || inv.nomor_bon || `INV-${String(inv.id).padStart(4, "0")}`}
                                                </p>
                                                <span className={`px-1.5 py-0.5 rounded text-4xs font-bold uppercase ${
                                                    inv.tipe_invoice === "retail"
                                                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                        : "bg-blue-50 text-blue-700 border border-blue-200"
                                                }`}>
                                                    {inv.tipe_invoice === "retail" ? "Retail POS" : "Servis"}
                                                </span>
                                            </div>
                                            <p className="font-semibold text-sm text-slate-900 truncate mt-0.5">
                                                {inv.tiket?.perangkat?.customer?.nama || inv.customer?.nama || inv.customer_nama || "Walk-in Cash"}
                                            </p>
                                            <p className="text-3xs text-slate-500 mt-0.5">
                                                {inv.tipe_invoice === "retail" ? "Kasir" : "Teknisi"}: {inv.tiket?.teknisi?.nama || inv.kasir_nama || "-"}
                                            </p>
                                            <div className="flex items-center gap-1.5 mt-1.5">
                                                <span className={`px-2 py-0.5 rounded-full text-3xs font-semibold uppercase ${
                                                    (inv.status_pembayaran || "lunas") === "lunas"
                                                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                        : inv.status_pembayaran === "dp_awal"
                                                        ? "bg-amber-50 text-amber-700 border border-amber-200"
                                                        : "bg-rose-50 text-rose-700 border border-rose-200"
                                                }`}>
                                                    {inv.status_pembayaran === "dp_awal" ? "DP Awal" : inv.status_pembayaran === "belum_lunas" ? "Belum Lunas" : "Lunas"}
                                                    {inv.status_pembayaran === "dibatalkan"
                                                        ? "Dibatalkan"
                                                        : inv.status_pembayaran === "dp_awal" || inv.status_pembayaran === "dp"
                                                        ? "DP Awal"
                                                        : inv.status_pembayaran === "belum_lunas"
                                                        ? "Belum Lunas"
                                                        : "Lunas"}
                                                </span>
                                                {inv.metode_pembayaran && (
                                                    <span className="text-3xs text-slate-400">&bull; {inv.metode_pembayaran}</span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="text-3xs text-slate-400 font-semibold uppercase">Total</p>
                                            <p className="font-bold text-sm text-slate-900 font-mono">{formatRupiah(inv.total_biaya)}</p>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-slate-100/80">
                                        <div className="min-w-0 text-3xs text-slate-500">
                                            <span className="block">Jasa {formatRupiah(inv.biaya_jasa)}</span>
                                            <span className="block">Part {formatRupiah(inv.biaya_sparepart)}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-3xs text-slate-400 whitespace-nowrap">
                                                {new Date(inv.created_at).toLocaleDateString("id-ID", { year: 'numeric', month: 'short', day: 'numeric' })}
                                            </span>
                                            <Link
                                                to={`/invoice/${inv.id}`}
                                                className="inline-flex items-center justify-center px-2.5 py-1.5 bg-slate-100 active:bg-slate-200 text-slate-700 rounded-lg text-3xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                                            >
                                                Lihat / Cetak
                                            </Link>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Desktop Table View (>= sm) */}
                        <table className="hidden lg:table w-full text-sm text-left whitespace-nowrap">
                        <thead className="table-header">
                            <tr>
                                <th className="px-6 py-3.5">No Tiket / Bon</th>
                                <th className="px-6 py-3.5">Customer</th>
                                <th className="px-6 py-3.5">Petugas</th>
                                <th className="px-6 py-3.5 text-right">Biaya Jasa</th>
                                <th className="px-6 py-3.5 text-right">Biaya Sparepart</th>
                                <th className="px-6 py-3.5 text-right">Total Tagihan</th>
                                <th className="px-6 py-3.5 text-center">Status</th>
                                <th className="px-6 py-3.5">Tanggal Invoice</th>
                                <th className="px-6 py-3.5 text-center w-28">Aksi</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {invoices.map((inv) => (
                                <tr 
                                    key={inv.id} 
                                    onClick={(e) => {
                                        if (e.target.closest('button, a, input, select, textarea, label, [role="button"]')) return;
                                        navigate(`/invoice/${inv.id}`);
                                    }}
                                    className="hover:bg-blue-50/40 cursor-pointer transition-colors group"
                                >
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-2">
                                            <span className="font-mono font-bold text-slate-700">
                                                {inv.tiket?.nomor_tiket || inv.nomor_bon || `INV-${String(inv.id).padStart(4, "0")}`}
                                            </span>
                                            <span className={`px-1.5 py-0.5 rounded text-4xs font-bold uppercase ${
                                                inv.tipe_invoice === "retail"
                                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                    : "bg-blue-50 text-blue-700 border border-blue-200"
                                            }`}>
                                                {inv.tipe_invoice === "retail" ? "Retail" : "Servis"}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 font-medium text-slate-900">
                                        <span className="truncate max-w-[190px] block" title={inv.tiket?.perangkat?.customer?.nama || inv.customer?.nama || inv.customer_nama || "Walk-in Cash"}>
                                            {inv.tiket?.perangkat?.customer?.nama || inv.customer?.nama || inv.customer_nama || "Walk-in Cash"}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-slate-600 text-xs">{inv.tiket?.teknisi?.nama || inv.kasir_nama || "-"}</td>
                                    <td className="px-6 py-4 text-right text-slate-600 font-mono text-xs">{formatRupiah(inv.biaya_jasa)}</td>
                                    <td className="px-6 py-4 text-right text-slate-600 font-mono text-xs">{formatRupiah(inv.biaya_sparepart)}</td>
                                    <td className="px-6 py-4 text-right font-bold text-slate-900 font-mono text-xs">{formatRupiah(inv.total_biaya)}</td>
                                    <td className="px-6 py-4 text-center">
                                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase ${
                                            (inv.status_pembayaran || "lunas") === "lunas"
                                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                : inv.status_pembayaran === "dp_awal"
                                                ? "bg-amber-50 text-amber-700 border border-amber-200"
                                                : "bg-rose-50 text-rose-700 border border-rose-200"
                                        }`}>
                                            {inv.status_pembayaran === "dp_awal" ? "DP Awal" : inv.status_pembayaran === "belum_lunas" ? "Belum Lunas" : "Lunas"}
                                            {inv.status_pembayaran === "dibatalkan"
                                                ? "Dibatalkan"
                                                : inv.status_pembayaran === "dp_awal" || inv.status_pembayaran === "dp"
                                                ? "DP Awal"
                                                : inv.status_pembayaran === "belum_lunas"
                                                ? "Belum Lunas"
                                                : "Lunas"}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-slate-500 text-xs">
                                        {new Date(inv.created_at).toLocaleDateString("id-ID", { year: 'numeric', month: 'short', day: 'numeric' })}
                                    </td>
                                    <td className="px-6 py-4 text-center">
                                        <Link 
                                            to={`/invoice/${inv.id}`}
                                            className="inline-flex items-center justify-center px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                                        >
                                            Lihat / Cetak
                                        </Link>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    </>
                )}
            </TableContainer>

            {/* Modal Rekapitulasi Laporan Keuangan Periodik */}
            {isReportModalOpen && reportData && (
                <div className="modal-shell">
                    <div 
                        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity" 
                        onClick={() => setIsReportModalOpen(false)}
                    ></div>

                    <div className="modal-panel max-w-4xl z-10">
                        <div className="modal-grabber" />
                        {/* Header Modal */}
                        <div className="px-6 py-5 bg-white border-b border-slate-100 flex items-center justify-between print:hidden">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center">
                                    <FileText className="w-5 h-5 text-blue-600" />
                                </div>
                                <div>
                                    <h3 className="font-bold text-lg text-slate-900">Laporan Keuangan & Performa Workshop</h3>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        Periode: {startDate ? new Date(startDate).toLocaleDateString("id-ID") : "Awal"} s/d {endDate ? new Date(endDate).toLocaleDateString("id-ID") : "Sekarang"}
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleDownloadReportPdf}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer border border-slate-200 shadow-2xs"
                                    title="Unduh Laporan Format PDF"
                                >
                                    <Download className="w-3.5 h-3.5 text-slate-500" />
                                    <span>PDF</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handlePrintReport}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-xs"
                                >
                                    <Printer className="w-4 h-4" />
                                    <span>Cetak Laporan</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsReportModalOpen(false)}
                                    className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        {/* Modal Printable Content */}
                        <div id="printable-invoice-report" className="p-6 overflow-y-auto space-y-6 text-slate-800">
                            {/* Kop Laporan Resmi */}
                            <div className="border-b border-slate-200 pb-4 flex justify-between items-start">
                                <div>
                                    <h2 className="text-xl font-bold text-slate-900">YANGVERSA COMPUTER (KOMPUTERAWET.COM)</h2>
                                    <p className="text-xs text-slate-500 mt-0.5">Laporan Rekapitulasi Operasional, Servis &amp; Penjualan Retail POS</p>
                                    <p className="text-xs text-slate-400 mt-1">Dicetak pada: {new Date().toLocaleDateString("id-ID", { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                                </div>
                                <div className="text-right">
                                    <span className="text-xs font-semibold px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-lg text-slate-700">
                                        Periode: {startDate || "Semua"} - {endDate || "Semua"}
                                    </span>
                                </div>
                            </div>

                            {/* Ringkasan Finansial Card Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
                                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                                    <span className="text-xs text-slate-500 font-medium block">Total Pendapatan (Omset)</span>
                                    <span className="text-lg font-bold text-blue-600 block mt-1">{formatRupiah(reportData.summary.totalPendapatan)}</span>
                                </div>
                                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                                    <span className="text-xs text-slate-500 font-medium block">Laba Jasa Servis</span>
                                    <span className="text-lg font-bold text-emerald-600 block mt-1">{formatRupiah(reportData.summary.totalJasa)}</span>
                                </div>
                                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                                    <span className="text-xs text-slate-500 font-medium block">Penjualan Suku Cadang</span>
                                    <span className="text-lg font-bold text-amber-600 block mt-1">{formatRupiah(reportData.summary.totalSparepart)}</span>
                                </div>
                            </div>

                            {/* Ringkasan Servis Unit */}
                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex justify-around text-xs">
                                <div><span className="text-slate-500">Unit Masuk:</span> <strong className="text-slate-900 ml-1">{reportData.summary.totalTiketMasuk}</strong></div>
                                <div><span className="text-slate-500">Unit Selesai:</span> <strong className="text-emerald-700 ml-1">{reportData.summary.tiketSelesai}</strong></div>
                                <div><span className="text-slate-500">Sedang Dikerjakan:</span> <strong className="text-blue-700 ml-1">{reportData.summary.tiketProses}</strong></div>
                                <div><span className="text-slate-500">Dibatalkan:</span> <strong className="text-rose-700 ml-1">{reportData.summary.tiketBatal}</strong></div>
                            </div>

                            {/* Tabel Performa Staf Teknisi */}
                            <div>
                                <h4 className="font-bold text-sm text-slate-900 mb-3 flex items-center gap-1.5">
                                    <User className="w-4 h-4 text-slate-500" />
                                    <span>Rekapitulasi Kinerja Teknisi pada Periode Ini</span>
                                </h4>
                                <div className="border border-slate-200 rounded-xl overflow-x-auto overflow-y-auto max-h-[280px] custom-scrollbar text-xs">
                                    <table className="w-full text-left">
                                        <thead className="bg-slate-100 text-slate-600 border-b border-slate-200 sticky top-0 z-10 shadow-[0_1px_0_0_#e2e8f0]">
                                            <tr>
                                                <th className="px-4 py-2.5">Nama Teknisi</th>
                                                <th className="px-4 py-2.5 text-center">Ditugaskan</th>
                                                <th className="px-4 py-2.5 text-center">Selesai</th>
                                                <th className="px-4 py-2.5 text-right">Kontribusi Omset</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {reportData.ringkasanTeknisi?.map((tek, idx) => (
                                                <tr key={idx} className="hover:bg-slate-50">
                                                    <td className="px-4 py-2.5 font-medium text-slate-900">{tek.nama}</td>
                                                    <td className="px-4 py-2.5 text-center text-slate-600">{tek.totalTiket}</td>
                                                    <td className="px-4 py-2.5 text-center font-bold text-emerald-600">{tek.tiketSelesai}</td>
                                                    <td className="px-4 py-2.5 text-right font-bold text-slate-900">{formatRupiah(tek.totalOmset)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <p className="text-2xs text-slate-400 text-center pt-2">
                                Dokumen ini dihasilkan secara otomatis oleh YVS Computer Workshop Management System.
                            </p>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
