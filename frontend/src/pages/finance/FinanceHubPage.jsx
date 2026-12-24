import { useState, useEffect } from "react";
import toast from "react-hot-toast";
import {
    Wallet,
    Clock,
    TrendingUp,
    TrendingDown,
    Users,
    Plus,
    Trash2,
    CheckCircle2,
    Lock,
    Unlock,
    RefreshCw,
    Printer,
    Banknote,
} from "lucide-react";
import api from "../../services/api";
import { useAuth } from "../../hooks/useAuth";
import PageHeader from "../../components/common/PageHeader";
import CustomSelect from "../../components/common/CustomSelect";

function formatRupiah(num) {
    return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(Number(num) || 0);
}

const EXPENSE_CATS = ["Kas Kecil", "Sewa", "Listrik & Air", "Internet", "Gaji & Tunjangan", "Alat Kerja", "Ongkir & Kurir", "Marketing", "Lainnya"];

export default function FinanceHubPage() {
    const { hasPermission, user } = useAuth();
    const canReport = hasPermission("invoices.report");
    const canManage = hasPermission("invoices.manage");
    const isSuperAdmin = Boolean(user?.is_super_admin);

    const [activeTab, setActiveTab] = useState("shift");

    // Shift state
    const [activeShift, setActiveShift] = useState(null);
    const [shifts, setShifts] = useState([]);
    const [modalAwal, setModalAwal] = useState("500000");
    const [uangFisik, setUangFisik] = useState("");
    const [shiftNote, setShiftNote] = useState("");
    const [loadingShift, setLoadingShift] = useState(false);

    // OpEx & Net Profit state
    const [expenses, setExpenses] = useState([]);
    const [netProfit, setNetProfit] = useState(null);
    const [expForm, setExpForm] = useState({
        kategori: "Kas Kecil",
        deskripsi: "",
        nominal: "",
        metode_pembayaran: "Tunai",
        sumber_dana: "kas_laci",
    });
    const [savingExp, setSavingExp] = useState(false);

    // Payroll state
    const now = new Date();
    const [periode, setPeriode] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
    const [payrollRows, setPayrollRows] = useState([]);
    const [payrollSummary, setPayrollSummary] = useState({ totalPayroll: 0, totalDibayar: 0 });
    const [generatingPayroll, setGeneratingPayroll] = useState(false);
    const [editingSlip, setEditingSlip] = useState(null);

    useEffect(() => {
        fetchShiftData();
    }, []);

    useEffect(() => {
        if (activeTab === "opex" && canReport) fetchOpexAndNetProfit();
        if (activeTab === "payroll" && canReport) fetchPayroll(periode);
    }, [activeTab, periode, canReport]);

    async function fetchShiftData() {
        try {
            const [actRes, listRes] = await Promise.all([
                api.get("/finance/shifts/active"),
                api.get("/finance/shifts"),
            ]);
            setActiveShift(actRes.data?.active || null);
            setShifts(Array.isArray(listRes.data) ? listRes.data : []);
        } catch {
            // Handled cleanly
        }
    }

    async function handleOpenShift(e) {
        e.preventDefault();
        setLoadingShift(true);
        try {
            await api.post("/finance/shifts/open", { modal_awal: Number(modalAwal) || 0, catatan: shiftNote });
            toast.success("Shift kasir dibuka!");
            setShiftNote("");
            fetchShiftData();
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal membuka shift kasir");
        } finally {
            setLoadingShift(false);
        }
    }

    async function handleCloseShift(e) {
        e.preventDefault();
        if (!activeShift) return;
        setLoadingShift(true);
        try {
            const res = await api.post(`/finance/shifts/${activeShift.id}/close`, {
                uang_fisik_laci: Number(uangFisik) || 0,
                catatan: shiftNote,
            });
            toast.success(res.data?.message || "Shift kasir ditutup!");
            setUangFisik("");
            setShiftNote("");
            fetchShiftData();
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal menutup shift kasir");
        } finally {
            setLoadingShift(false);
        }
    }

    async function fetchOpexAndNetProfit() {
        try {
            const [expRes, npRes] = await Promise.all([
                api.get("/finance/expenses"),
                api.get("/finance/net-profit"),
            ]);
            setExpenses(Array.isArray(expRes.data?.data) ? expRes.data.data : []);
            setNetProfit(npRes.data || null);
        } catch {
            toast.error("Gagal memuat data pengeluaran & laba bersih");
        }
    }

    async function handleAddExpense(e) {
        e.preventDefault();
        setSavingExp(true);
        try {
            await api.post("/finance/expenses", {
                ...expForm,
                nominal: Number(expForm.nominal) || 0,
            });
            toast.success("Pengeluaran berhasil dicatat");
            setExpForm({ kategori: "Kas Kecil", deskripsi: "", nominal: "", metode_pembayaran: "Tunai", sumber_dana: "kas_laci" });
            fetchOpexAndNetProfit();
            fetchShiftData();
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal mencatat pengeluaran");
        } finally {
            setSavingExp(false);
        }
    }

    async function handleDeleteExpense(id) {
        try {
            await api.delete(`/finance/expenses/${id}`);
            toast.success("Pengeluaran dihapus");
            fetchOpexAndNetProfit();
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal menghapus pengeluaran");
        }
    }

    async function fetchPayroll(p) {
        try {
            const res = await api.get("/finance/payroll", { params: { periode: p } });
            setPayrollRows(Array.isArray(res.data?.data) ? res.data.data : []);
            setPayrollSummary({ totalPayroll: res.data?.totalPayroll || 0, totalDibayar: res.data?.totalDibayar || 0 });
        } catch {
            toast.error("Gagal memuat data payroll");
        }
    }

    async function handleGeneratePayroll() {
        setGeneratingPayroll(true);
        try {
            const res = await api.post("/finance/payroll/generate", { periode });
            toast.success(res.data?.message || "Payroll berhasil dihitung!");
            fetchPayroll(periode);
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal menghitung payroll");
        } finally {
            setGeneratingPayroll(false);
        }
    }

    async function handleSaveSlipEdit(e) {
        e.preventDefault();
        if (!editingSlip) return;
        try {
            await api.put(`/finance/payroll/${editingSlip.id}`, editingSlip);
            toast.success("Slip gaji diperbarui");
            setEditingSlip(null);
            fetchPayroll(periode);
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal memperbarui slip gaji");
        }
    }

    async function handlePaySlip(slip) {
        try {
            const res = await api.post(`/finance/payroll/${slip.id}/pay`, { catat_ke_opex: true });
            toast.success(res.data?.message || "Slip gaji ditandai dibayar!");
            fetchPayroll(periode);
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal menandai dibayar");
        }
    }

    function printSlipPdf(slip) {
        const win = window.open("", "_blank", "width=520,height=680");
        if (!win) {
            toast.error("Izinkan popup browser untuk mencetak slip gaji.");
            return;
        }
        const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
        win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Slip Gaji ${esc(slip.user_nama)} (${esc(slip.periode)})</title>
        <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; font-size: 13px; }
            h2 { margin: 0 0 4px; } .sub { color: #64748b; font-size: 12px; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            td { padding: 7px 4px; border-bottom: 1px solid #e2e8f0; }
            .right { text-align: right; font-family: monospace; font-weight: 700; }
            .total td { font-size: 15px; font-weight: 900; border-top: 2px solid #0f172a; background: #f8fafc; }
        </style></head><body>
            <h2>SLIP GAJI & KOMISI — YANGVERSA COMPUTER</h2>
            <div class="sub">Periode: <strong>${esc(slip.periode)}</strong> · Status: <strong>${esc(String(slip.status || "").toUpperCase())}</strong></div>
            <div><strong>Nama Staf:</strong> ${esc(slip.user_nama)} (${esc(slip.jabatan || "Staff")})</div>
            <div><strong>Kehadiran:</strong> ${slip.hari_hadir} hari · Keterlambatan: ${slip.menit_terlambat} menit · Omzet Jasa Servis: ${esc(formatRupiah(slip.total_omzet_servis))}</div>
            <table>
                <tr><td>Gaji Pokok</td><td class="right">${esc(formatRupiah(slip.gaji_pokok))}</td></tr>
                <tr><td>Tunjangan Kehadiran</td><td class="right">${esc(formatRupiah(slip.tunjangan_hadir))}</td></tr>
                <tr><td>Komisi Jasa Servis (${slip.persen_komisi}%)</td><td class="right">${esc(formatRupiah(slip.komisi_servis))}</td></tr>
                <tr><td>Bonus</td><td class="right">${esc(formatRupiah(slip.bonus))}</td></tr>
                <tr><td>Potongan Keterlambatan</td><td class="right" style="color:#be123c">- ${esc(formatRupiah(slip.potongan_terlambat))}</td></tr>
                <tr><td>Potongan Lainnya</td><td class="right" style="color:#be123c">- ${esc(formatRupiah(slip.potongan_lain))}</td></tr>
                <tr class="total"><td>TOTAL DITERIMA (TAKE HOME PAY)</td><td class="right">${esc(formatRupiah(slip.total_gaji))}</td></tr>
            </table>
            <script>window.onload=function(){ setTimeout(function(){ window.print(); }, 250); };</script>
        </body></html>`);
        win.document.close();
    }

    return (
        <div className="space-y-5">
            <PageHeader
                icon={Wallet}
                title="Keuangan, Tutup Kasir & Payroll"
                subtitle="Rekonsiliasi laci kasir harian, pengeluaran operasional (OpEx), laba bersih, dan slip gaji staf"
            />

            {/* Segmented Tabs — fits cleanly on 360px+ phones without overflow */}
            <div className="grid grid-cols-3 gap-1 p-1.5 bg-slate-200/70 rounded-2xl w-full sm:max-w-xl">
                {[
                    { id: "shift", label: "Kasir Harian", fullLabel: "Tutup Kasir Harian", icon: Clock, show: true },
                    { id: "opex", label: "OpEx & Laba", fullLabel: "OpEx & Laba Bersih", icon: TrendingUp, show: canReport },
                    { id: "payroll", label: "Payroll", fullLabel: "Payroll & Komisi", icon: Users, show: canReport },
                ].filter((t) => t.show).map((tab) => {
                    const Icon = tab.icon;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id)}
                            className={`min-w-0 py-2 px-2 sm:px-3 rounded-xl text-2xs sm:text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                                activeTab === tab.id ? "bg-white text-blue-600 shadow-xs" : "text-slate-600 hover:text-slate-900"
                            }`}
                        >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate sm:hidden">{tab.label}</span>
                            <span className="truncate hidden sm:inline">{tab.fullLabel}</span>
                        </button>
                    );
                })}
            </div>

            {/* TAB 1: TUTUP KASIR HARIAN */}
            {activeTab === "shift" && (
                <div className="space-y-4">
                    {activeShift ? (
                        <div className="bg-white rounded-2xl border border-emerald-200 shadow-2xs p-5 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                                        <Unlock className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-bold text-slate-900">Shift Kasir Aktif — {activeShift.kasir_nama}</h3>
                                        <p className="text-2xs text-slate-500">Dibuka: {new Date(activeShift.opened_at).toLocaleString("id-ID")} · {activeShift.transaksi_count || 0} transaksi tercatat</p>
                                    </div>
                                </div>
                                <span className="px-2.5 py-1 rounded-full text-2xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">SHIFT TERBUKA</span>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
                                {[
                                    { label: "Modal Laci Awal", val: activeShift.modal_awal },
                                    { label: "Masuk Tunai", val: activeShift.total_tunai_sistem },
                                    { label: "Kas Kecil Keluar", val: activeShift.total_kas_kecil },
                                    { label: "Transfer + QRIS", val: (activeShift.total_transfer_sistem || 0) + (activeShift.total_qris_sistem || 0) },
                                    { label: "Target Fisik Laci", val: activeShift.expected_cash_laci, span: true },
                                ].map((c) => (
                                    <div key={c.label} className={`min-w-0 p-3 rounded-xl bg-slate-50 border border-slate-200/80 ${c.span ? "col-span-2 sm:col-span-1" : ""}`}>
                                        <p className="text-2xs font-semibold text-slate-500 truncate">{c.label}</p>
                                        <p className="text-base xs:text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5 truncate">{formatRupiah(c.val)}</p>
                                    </div>
                                ))}
                            </div>

                            {canManage && (
                                <form onSubmit={handleCloseShift} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100 items-end">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">Hitung Uang Fisik di Laci (Rp)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            required
                                            value={uangFisik}
                                            onChange={(e) => setUangFisik(e.target.value)}
                                            placeholder={String(activeShift.expected_cash_laci || 0)}
                                            className="w-full h-10 px-3 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono font-bold text-slate-900"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Tutup Shift (Opsional)</label>
                                        <input
                                            type="text"
                                            value={shiftNote}
                                            onChange={(e) => setShiftNote(e.target.value)}
                                            placeholder="Mis. Setor ke Bu Arni / aman"
                                            className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={loadingShift}
                                        className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <Lock className="w-3.5 h-3.5" />
                                        <span>{loadingShift ? "Menutup..." : "Tutup Kasir & Rekap Selisih"}</span>
                                    </button>
                                </form>
                            )}
                        </div>
                    ) : (
                        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                            <h3 className="text-sm font-bold text-slate-900">Buka Shift Kasir Baru</h3>
                            <p className="text-xs text-slate-500">Catat modal awal laci kasir sebelum memulai transaksi harian agar rekonsiliasi tutup toko akurat.</p>
                            {canManage && (
                                <form onSubmit={handleOpenShift} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">Modal Awal Laci (Rp)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={modalAwal}
                                            onChange={(e) => setModalAwal(e.target.value)}
                                            className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold text-slate-900"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Pembukaan</label>
                                        <input
                                            type="text"
                                            value={shiftNote}
                                            onChange={(e) => setShiftNote(e.target.value)}
                                            placeholder="Shift pagi Pekayon"
                                            className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={loadingShift}
                                        className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                        <Unlock className="w-3.5 h-3.5" />
                                        <span>{loadingShift ? "Membuka..." : "Buka Shift Kasir"}</span>
                                    </button>
                                </form>
                            )}
                        </div>
                    )}

                    {/* History: Mobile Cards (< md) + Desktop Table (>= md) */}
                    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 font-bold text-xs text-slate-800 uppercase tracking-wider">
                            Riwayat Tutup Kasir Harian
                        </div>
                        <div className="md:hidden divide-y divide-slate-100">
                            {shifts.length === 0 ? (
                                <p className="px-4 py-8 text-center text-xs text-slate-400">Belum ada riwayat shift kasir.</p>
                            ) : shifts.map((s) => (
                                <div key={s.id} className="p-4 space-y-2 text-xs">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="font-bold text-slate-900 truncate">{s.kasir_nama}</p>
                                            <p className="text-2xs text-slate-500">{new Date(s.opened_at).toLocaleString("id-ID")}</p>
                                        </div>
                                        <span className="font-mono font-bold shrink-0">
                                            {s.selisih == null ? <span className="text-amber-600">Aktif</span> : (
                                                <span className={s.selisih === 0 ? "text-emerald-600" : s.selisih > 0 ? "text-blue-600" : "text-rose-600"}>
                                                    {s.selisih > 0 ? `+${formatRupiah(s.selisih)}` : formatRupiah(s.selisih)}
                                                </span>
                                            )}
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                                        <div className="min-w-0"><span className="text-2xs text-slate-400 block">Modal Awal</span><span className="font-mono font-semibold text-slate-800 truncate block">{formatRupiah(s.modal_awal)}</span></div>
                                        <div className="min-w-0"><span className="text-2xs text-slate-400 block">Tunai Sistem</span><span className="font-mono font-semibold text-emerald-700 truncate block">{formatRupiah(s.total_tunai_sistem)}</span></div>
                                        <div className="min-w-0"><span className="text-2xs text-slate-400 block">Transfer/QRIS</span><span className="font-mono font-semibold text-blue-700 truncate block">{formatRupiah((s.total_transfer_sistem || 0) + (s.total_qris_sistem || 0))}</span></div>
                                        <div className="min-w-0"><span className="text-2xs text-slate-400 block">Fisik Laci</span><span className="font-mono font-bold text-slate-900 truncate block">{s.uang_fisik_laci != null ? formatRupiah(s.uang_fisik_laci) : "-"}</span></div>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                                    <tr>
                                        <th className="px-4 py-2.5">Tanggal / Kasir</th>
                                        <th className="px-4 py-2.5 text-right">Modal Awal</th>
                                        <th className="px-4 py-2.5 text-right">Tunai Sistem</th>
                                        <th className="px-4 py-2.5 text-right">Transfer/QRIS</th>
                                        <th className="px-4 py-2.5 text-right">Fisik Laci</th>
                                        <th className="px-4 py-2.5 text-right">Selisih</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {shifts.length === 0 ? (
                                        <tr><td colSpan="6" className="px-4 py-8 text-center text-slate-400">Belum ada riwayat shift kasir.</td></tr>
                                    ) : shifts.map((s) => (
                                        <tr key={s.id} className="hover:bg-slate-50/60">
                                            <td className="px-4 py-2.5">
                                                <p className="font-bold text-slate-900">{s.kasir_nama}</p>
                                                <p className="text-2xs text-slate-500">{new Date(s.opened_at).toLocaleString("id-ID")}</p>
                                            </td>
                                            <td className="px-4 py-2.5 text-right font-mono">{formatRupiah(s.modal_awal)}</td>
                                            <td className="px-4 py-2.5 text-right font-mono text-emerald-700 font-semibold">{formatRupiah(s.total_tunai_sistem)}</td>
                                            <td className="px-4 py-2.5 text-right font-mono text-blue-700">{formatRupiah((s.total_transfer_sistem || 0) + (s.total_qris_sistem || 0))}</td>
                                            <td className="px-4 py-2.5 text-right font-mono font-bold">{s.uang_fisik_laci != null ? formatRupiah(s.uang_fisik_laci) : "-"}</td>
                                            <td className="px-4 py-2.5 text-right font-mono font-bold">
                                                {s.selisih == null ? <span className="text-amber-600">Aktif</span> : (
                                                    <span className={s.selisih === 0 ? "text-emerald-600" : s.selisih > 0 ? "text-blue-600" : "text-rose-600"}>
                                                        {s.selisih > 0 ? `+${formatRupiah(s.selisih)}` : formatRupiah(s.selisih)}
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 2: OPEX & LABA BERSIH */}
            {activeTab === "opex" && canReport && (
                <div className="space-y-4">
                    {netProfit && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
                            <div className="min-w-0 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200">
                                <p className="text-2xs font-bold text-slate-500 uppercase truncate">Omzet Bulan Ini</p>
                                <p className="text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 mt-1 truncate">{formatRupiah(netProfit.totalOmzet)}</p>
                            </div>
                            <div className="min-w-0 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200">
                                <p className="text-2xs font-bold text-slate-500 uppercase truncate">Modal (HPP)</p>
                                <p className="text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-700 mt-1 truncate">{formatRupiah(netProfit.totalHpp)}</p>
                            </div>
                            <div className="min-w-0 bg-white p-3.5 sm:p-4 rounded-2xl border border-blue-200">
                                <p className="text-2xs font-bold text-blue-600 uppercase truncate">Laba Kotor</p>
                                <p className="text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums text-blue-700 mt-1 truncate">{formatRupiah(netProfit.labaKotor)}</p>
                            </div>
                            <div className="min-w-0 bg-white p-3.5 sm:p-4 rounded-2xl border border-rose-200">
                                <p className="text-2xs font-bold text-rose-600 uppercase truncate">Total OpEx</p>
                                <p className="text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums text-rose-700 mt-1 truncate">{formatRupiah(netProfit.totalOpex)}</p>
                            </div>
                            <div className={`min-w-0 p-3.5 sm:p-4 rounded-2xl border col-span-2 sm:col-span-2 lg:col-span-1 ${netProfit.labaBersih >= 0 ? "bg-emerald-50 border-emerald-300" : "bg-rose-50 border-rose-300"}`}>
                                <p className="text-2xs font-bold uppercase text-slate-700 truncate">Laba Bersih</p>
                                <p className={`text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums mt-1 truncate ${netProfit.labaBersih >= 0 ? "text-emerald-800" : "text-rose-800"}`}>
                                    {formatRupiah(netProfit.labaBersih)}
                                </p>
                                <p className="text-2xs text-slate-600">Net Margin {netProfit.netMarginPersen}%</p>
                            </div>
                        </div>
                    )}

                    {/* Form Catat Pengeluaran */}
                    <form onSubmit={handleAddExpense} className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                        <div className="sm:col-span-2">
                            <label className="block text-2xs font-bold text-slate-600 mb-1">Kategori</label>
                            <CustomSelect value={expForm.kategori} onChange={(e) => setExpForm({ ...expForm, kategori: e.target.value })} label="Kategori">
                                {EXPENSE_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
                            </CustomSelect>
                        </div>
                        <div className="sm:col-span-4">
                            <label className="block text-2xs font-bold text-slate-600 mb-1">Deskripsi Pengeluaran</label>
                            <input
                                type="text"
                                required
                                value={expForm.deskripsi}
                                onChange={(e) => setExpForm({ ...expForm, deskripsi: e.target.value })}
                                placeholder="Mis. Bayar token listrik / Ongkir kurir sparepart"
                                className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-2xs font-bold text-slate-600 mb-1">Nominal (Rp)</label>
                            <input
                                type="number"
                                min="1"
                                required
                                value={expForm.nominal}
                                onChange={(e) => setExpForm({ ...expForm, nominal: e.target.value })}
                                className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="block text-2xs font-bold text-slate-600 mb-1">Sumber Dana</label>
                            <CustomSelect value={expForm.sumber_dana} onChange={(e) => setExpForm({ ...expForm, sumber_dana: e.target.value })} label="Sumber">
                                <option value="kas_laci">Kas Laci (Potong Shift)</option>
                                <option value="rekening_toko">Rekening Toko</option>
                            </CustomSelect>
                        </div>
                        <div className="sm:col-span-2">
                            <button type="submit" disabled={savingExp} className="w-full h-10 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                                <Plus className="w-3.5 h-3.5" />
                                <span>{savingExp ? "Simpan..." : "Catat OpEx"}</span>
                            </button>
                        </div>
                    </form>

                    {/* Expense List: Mobile Cards (< md) + Desktop Table (>= md) */}
                    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                        <div className="md:hidden divide-y divide-slate-100">
                            {expenses.length === 0 ? (
                                <p className="px-4 py-8 text-center text-xs text-slate-400">Belum ada pengeluaran tercatat.</p>
                            ) : expenses.map((ex) => (
                                <div key={ex.id} className="p-4 flex items-start justify-between gap-3 text-xs">
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-2xs">{ex.kategori}</span>
                                            <span className="text-2xs text-slate-400 font-mono">{new Date(ex.tanggal).toLocaleDateString("id-ID")}</span>
                                        </div>
                                        <p className="font-semibold text-slate-900 break-words">{ex.deskripsi}</p>
                                        <p className="text-2xs text-slate-500">{ex.sumber_dana === "kas_laci" ? "Kas Laci" : "Rekening Toko"}</p>
                                    </div>
                                    <div className="text-right shrink-0 space-y-1">
                                        <p className="font-mono font-bold text-rose-700">{formatRupiah(ex.nominal)}</p>
                                        <button type="button" onClick={() => handleDeleteExpense(ex.id)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer" title="Hapus">
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                                    <tr>
                                        <th className="px-4 py-2.5">Tanggal</th>
                                        <th className="px-4 py-2.5">Kategori</th>
                                        <th className="px-4 py-2.5">Deskripsi</th>
                                        <th className="px-4 py-2.5">Sumber</th>
                                        <th className="px-4 py-2.5 text-right">Nominal</th>
                                        <th className="px-4 py-2.5 text-center">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {expenses.length === 0 ? (
                                        <tr><td colSpan="6" className="px-4 py-8 text-center text-slate-400">Belum ada pengeluaran tercatat.</td></tr>
                                    ) : expenses.map((ex) => (
                                        <tr key={ex.id} className="hover:bg-slate-50/60">
                                            <td className="px-4 py-2.5 font-mono text-slate-600">{new Date(ex.tanggal).toLocaleDateString("id-ID")}</td>
                                            <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-2xs">{ex.kategori}</span></td>
                                            <td className="px-4 py-2.5 font-semibold text-slate-900">{ex.deskripsi}</td>
                                            <td className="px-4 py-2.5 text-slate-500">{ex.sumber_dana === "kas_laci" ? "Kas Laci" : "Rekening Toko"}</td>
                                            <td className="px-4 py-2.5 text-right font-mono font-bold text-rose-700">{formatRupiah(ex.nominal)}</td>
                                            <td className="px-4 py-2.5 text-center">
                                                <button type="button" onClick={() => handleDeleteExpense(ex.id)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer" title="Hapus">
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 3: PAYROLL & KOMISI */}
            {activeTab === "payroll" && canReport && (
                <div className="space-y-4">
                    <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div>
                                <label className="block text-2xs font-bold text-slate-500 uppercase">Periode Gaji</label>
                                <input
                                    type="month"
                                    value={periode}
                                    onChange={(e) => setPeriode(e.target.value)}
                                    className="mt-0.5 h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                                />
                            </div>
                            <div className="text-xs">
                                <p className="text-slate-500">Total Payroll: <strong className="font-mono text-slate-900">{formatRupiah(payrollSummary.totalPayroll)}</strong></p>
                                <p className="text-emerald-600">Sudah Dibayar: <strong className="font-mono">{formatRupiah(payrollSummary.totalDibayar)}</strong></p>
                            </div>
                        </div>
                        <button
                            type="button"
                            disabled={generatingPayroll}
                            onClick={handleGeneratePayroll}
                            className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${generatingPayroll ? "animate-spin" : ""}`} />
                            <span>{generatingPayroll ? "Menghitung..." : "Hitung Otomatis (Absensi + Komisi)"}</span>
                        </button>
                    </div>

                    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                        {/* Mobile Payroll Cards (< md) */}
                        <div className="md:hidden divide-y divide-slate-100">
                            {payrollRows.length === 0 ? (
                                <p className="px-4 py-8 text-center text-xs text-slate-400">Klik "Hitung Otomatis" untuk membuat draft slip gaji periode {periode}.</p>
                            ) : payrollRows.map((r) => (
                                <div key={r.id} className="p-4 space-y-2.5 text-xs">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="font-bold text-slate-900 truncate">{r.user_nama}</p>
                                            <p className="text-2xs text-slate-500 uppercase">{r.jabatan} · {r.hari_hadir} hr · {r.menit_terlambat} mnt telat</p>
                                        </div>
                                        <p className="font-mono font-black text-sm text-slate-900 shrink-0">{formatRupiah(r.total_gaji)}</p>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-2xs">
                                        <div className="min-w-0"><span className="text-slate-400 block">Pokok + Tunj</span><span className="font-mono font-semibold text-slate-800 truncate block">{formatRupiah(r.gaji_pokok + r.tunjangan_hadir)}</span></div>
                                        <div className="min-w-0"><span className="text-slate-400 block">Komisi ({r.persen_komisi}%)</span><span className="font-mono font-semibold text-blue-700 truncate block">{formatRupiah(r.komisi_servis)}</span></div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <button type="button" onClick={() => printSlipPdf(r)} className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer">
                                            <Printer className="w-3 h-3" /><span>Cetak Slip</span>
                                        </button>
                                        {r.status !== "dibayar" ? (
                                            <>
                                                <button type="button" onClick={() => setEditingSlip({ ...r })} className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-2xs font-bold cursor-pointer">Edit</button>
                                                {isSuperAdmin && (
                                                    <button type="button" onClick={() => handlePaySlip(r)} className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-2xs font-bold inline-flex items-center gap-1 cursor-pointer">
                                                        <Banknote className="w-3 h-3" /><span>Bayar</span>
                                                    </button>
                                                )}
                                            </>
                                        ) : (
                                            <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-2xs font-bold inline-flex items-center gap-1">
                                                <CheckCircle2 className="w-3 h-3" /><span>Dibayar</span>
                                            </span>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                                    <tr>
                                        <th className="px-4 py-2.5">Staf</th>
                                        <th className="px-4 py-2.5 text-center">Hadir / Telat</th>
                                        <th className="px-4 py-2.5 text-right">Gaji Pokok + Tunj</th>
                                        <th className="px-4 py-2.5 text-right">Komisi Servis</th>
                                        <th className="px-4 py-2.5 text-right">Total Gaji</th>
                                        <th className="px-4 py-2.5 text-center">Status &amp; Aksi</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {payrollRows.length === 0 ? (
                                        <tr><td colSpan="6" className="px-4 py-8 text-center text-slate-400">Klik "Hitung Otomatis" untuk membuat draft slip gaji periode {periode}.</td></tr>
                                    ) : payrollRows.map((r) => (
                                        <tr key={r.id} className="hover:bg-slate-50/60">
                                            <td className="px-4 py-2.5">
                                                <p className="font-bold text-slate-900">{r.user_nama}</p>
                                                <p className="text-2xs text-slate-500 uppercase">{r.jabatan}</p>
                                            </td>
                                            <td className="px-4 py-2.5 text-center font-mono">
                                                <span>{r.hari_hadir} hr</span> · <span className={r.menit_terlambat > 0 ? "text-rose-600" : "text-emerald-600"}>{r.menit_terlambat} mnt</span>
                                            </td>
                                            <td className="px-4 py-2.5 text-right font-mono">{formatRupiah(r.gaji_pokok + r.tunjangan_hadir)}</td>
                                            <td className="px-4 py-2.5 text-right font-mono text-blue-700 font-semibold">
                                                {formatRupiah(r.komisi_servis)} <span className="text-3xs text-slate-400">({r.persen_komisi}%)</span>
                                            </td>
                                            <td className="px-4 py-2.5 text-right font-mono font-black text-slate-900">{formatRupiah(r.total_gaji)}</td>
                                            <td className="px-4 py-2.5">
                                                <div className="flex items-center justify-center gap-1.5">
                                                    <button type="button" onClick={() => printSlipPdf(r)} className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer">
                                                        <Printer className="w-3 h-3" /><span>Slip</span>
                                                    </button>
                                                    {r.status !== "dibayar" ? (
                                                        <>
                                                            <button type="button" onClick={() => setEditingSlip({ ...r })} className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-2xs font-bold cursor-pointer">Edit</button>
                                                            {isSuperAdmin && (
                                                                <button type="button" onClick={() => handlePaySlip(r)} className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-2xs font-bold inline-flex items-center gap-1 cursor-pointer">
                                                                    <Banknote className="w-3 h-3" /><span>Bayar</span>
                                                                </button>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-2xs font-bold inline-flex items-center gap-1">
                                                            <CheckCircle2 className="w-3 h-3" /><span>Dibayar</span>
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Slip Modal */}
            {editingSlip && (
                <div className="modal-shell z-[100]">
                    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setEditingSlip(null)} />
                    <div className="modal-panel modal-surface max-w-md z-10 flex flex-col overflow-hidden">
                        <div className="modal-header shrink-0 px-5 py-4 border-b border-slate-100 bg-slate-50">
                            <h3 className="font-bold text-slate-900 text-sm">Edit Slip Gaji — {editingSlip.user_nama}</h3>
                        </div>
                        <form onSubmit={handleSaveSlipEdit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                            <div className="modal-body overflow-y-auto flex-1 p-5 grid grid-cols-2 gap-3 text-xs">
                                {[
                                    ["gaji_pokok", "Gaji Pokok (Rp)"],
                                    ["tunjangan_hadir", "Tunjangan Hadir (Rp)"],
                                    ["persen_komisi", "Komisi Servis (%)"],
                                    ["bonus", "Bonus (Rp)"],
                                    ["potongan_terlambat", "Potongan Telat (Rp)"],
                                    ["potongan_lain", "Potongan Lain (Rp)"],
                                ].map(([key, label]) => (
                                    <div key={key}>
                                        <label className="block font-bold text-slate-600 mb-1">{label}</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={editingSlip[key] ?? 0}
                                            onChange={(e) => setEditingSlip({ ...editingSlip, [key]: e.target.value })}
                                            className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold"
                                        />
                                    </div>
                                ))}
                            </div>
                            <div className="modal-footer shrink-0 px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
                                <button type="button" onClick={() => setEditingSlip(null)} className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold cursor-pointer">Batal</button>
                                <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer">Simpan Perubahan</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
