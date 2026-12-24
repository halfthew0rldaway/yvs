import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { Laptop, Plus, Search, ShoppingBag, Edit3, X, CheckCircle2 } from "lucide-react";
import api from "../../services/api";
import { useAuth } from "../../hooks/useAuth";
import PageHeader from "../../components/common/PageHeader";
import CustomSelect from "../../components/common/CustomSelect";

function formatRupiah(num) {
    return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(Number(num) || 0);
}

const STATUS_META = {
    masuk_lelang: { label: "Masuk Lelang", cls: "bg-slate-100 text-slate-700 border-slate-200" },
    qc_refurbish: { label: "QC / Refurbish", cls: "bg-amber-50 text-amber-800 border-amber-200" },
    siap_jual: { label: "Siap Jual", cls: "bg-blue-50 text-blue-700 border-blue-200" },
    terjual: { label: "Terjual", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    kanibal_part: { label: "Kanibal Part", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};

const EMPTY_UNIT = {
    batch_lelang: "",
    jenis_perangkat: "Laptop",
    merek: "",
    model: "",
    serial_number: "",
    spesifikasi: "",
    kondisi_awal: "",
    harga_beli_lelang: "",
    biaya_part_upgrade: 0,
    biaya_jasa_internal: 0,
    harga_jual_target: "",
    status: "masuk_lelang",
    catatan: "",
};

export default function RefurbishList() {
    const { hasPermission } = useAuth();
    const canManage = hasPermission("inventory.manage");
    const canSell = hasPermission("invoices.manage");
    const navigate = useNavigate();

    const [units, setUnits] = useState([]);
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState("all");
    const [search, setSearch] = useState("");

    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form, setForm] = useState(EMPTY_UNIT);
    const [saving, setSaving] = useState(false);

    const [sellTarget, setSellTarget] = useState(null);
    const [sellForm, setSellForm] = useState({ customer_nama: "Walk-in Cash", customer_telepon: "", harga_terjual: "", metode_pembayaran: "Transfer Bank" });
    const [selling, setSelling] = useState(false);

    useEffect(() => {
        fetchUnits();
    }, [statusFilter]);

    async function fetchUnits(q = search) {
        setLoading(true);
        try {
            const res = await api.get("/refurbish", { params: { status: statusFilter, search: q || undefined } });
            setUnits(Array.isArray(res.data?.data) ? res.data.data : []);
            setSummary(res.data?.summary || null);
        } catch {
            toast.error("Gagal memuat data unit lelang/refurbish");
        } finally {
            setLoading(false);
        }
    }

    function openCreate() {
        setEditingId(null);
        setForm(EMPTY_UNIT);
        setModalOpen(true);
    }

    function openEdit(u) {
        setEditingId(u.id);
        setForm({
            batch_lelang: u.batch_lelang || "",
            jenis_perangkat: u.jenis_perangkat || "Laptop",
            merek: u.merek || "",
            model: u.model || "",
            serial_number: u.serial_number || "",
            spesifikasi: u.spesifikasi || "",
            kondisi_awal: u.kondisi_awal || "",
            harga_beli_lelang: u.harga_beli_lelang ?? "",
            biaya_part_upgrade: u.biaya_part_upgrade ?? 0,
            biaya_jasa_internal: u.biaya_jasa_internal ?? 0,
            harga_jual_target: u.harga_jual_target ?? "",
            status: u.status || "masuk_lelang",
            catatan: u.catatan || "",
        });
        setModalOpen(true);
    }

    async function handleSave(e) {
        e.preventDefault();
        setSaving(true);
        try {
            if (editingId) {
                await api.put(`/refurbish/${editingId}`, form);
                toast.success("Unit lelang diperbarui");
            } else {
                await api.post("/refurbish", form);
                toast.success("Unit lelang berhasil ditambahkan");
            }
            setModalOpen(false);
            fetchUnits();
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal menyimpan unit lelang");
        } finally {
            setSaving(false);
        }
    }

    async function handleSell(e) {
        e.preventDefault();
        if (!sellTarget) return;
        setSelling(true);
        try {
            const res = await api.post(`/refurbish/${sellTarget.id}/sell`, {
                ...sellForm,
                harga_terjual: Number(sellForm.harga_terjual) || 0,
            });
            toast.success(res.data?.message || "Unit terjual & nota POS diterbitkan!");
            const invId = res.data?.data?.invoice_id;
            setSellTarget(null);
            fetchUnits();
            if (invId) navigate(`/invoice/${invId}`);
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal memproses penjualan unit");
        } finally {
            setSelling(false);
        }
    }

    return (
        <div className="space-y-5">
            <PageHeader
                icon={Laptop}
                title="Unit Lelang & Refurbish"
                subtitle="Lacak pembelian unit lelang, biaya upgrade RAM/SSD, total HPP, hingga penjualan langsung ke Kasir POS"
                actions={canManage && (
                    <button
                        type="button"
                        onClick={openCreate}
                        className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                        <Plus className="w-4 h-4" />
                        <span>Tambah Unit Lelang</span>
                    </button>
                )}
            />

            {summary && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                    <div className="min-w-0 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200">
                        <p className="text-2xs font-bold text-slate-500 uppercase truncate">Total Unit</p>
                        <p className="text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5 truncate">{summary.totalUnit}</p>
                        <p className="text-2xs text-slate-500 truncate">{summary.dalamProses} proses · {summary.siapJual} siap jual</p>
                    </div>
                    <div className="min-w-0 bg-white p-3.5 sm:p-4 rounded-2xl border border-blue-200">
                        <p className="text-2xs font-bold text-blue-600 uppercase truncate">Potensi Siap Jual</p>
                        <p className="text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums text-blue-800 mt-1 truncate">{formatRupiah(summary.potensiJualSiap)}</p>
                    </div>
                    {summary.totalInvestasiHpp !== undefined && (
                        <div className="min-w-0 bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200">
                            <p className="text-2xs font-bold text-slate-500 uppercase truncate">Modal HPP Tersimpan</p>
                            <p className="text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 mt-1 truncate">{formatRupiah(summary.totalInvestasiHpp)}</p>
                        </div>
                    )}
                    {summary.realizedProfit !== undefined && (
                        <div className="min-w-0 bg-emerald-50 p-3.5 sm:p-4 rounded-2xl border border-emerald-200">
                            <p className="text-2xs font-bold text-emerald-700 uppercase truncate">Profit ({summary.terjual} unit)</p>
                            <p className="text-base xs:text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-800 mt-1 truncate">{formatRupiah(summary.realizedProfit)}</p>
                        </div>
                    )}
                </div>
            )}

            {/* Search & Status Filter */}
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
                <form onSubmit={(e) => { e.preventDefault(); fetchUnits(search); }} className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Cari kode unit, merek, model, SN, atau batch lelang..."
                        className="w-full h-9 pl-10 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                    />
                </form>
                <div className="flex flex-wrap gap-1.5">
                    {[["all", "Semua"], ...Object.entries(STATUS_META).map(([k, v]) => [k, v.label])].map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setStatusFilter(key)}
                            className={`px-2.5 py-1.5 rounded-lg text-2xs font-bold border cursor-pointer ${
                                statusFilter === key ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                            }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Cards Grid */}
            {loading ? (
                <div className="py-12 text-center text-xs text-slate-400">Memuat inventaris unit lelang...</div>
            ) : units.length === 0 ? (
                <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 text-xs text-slate-500">
                    Belum ada unit lelang/refurbish pada filter ini.
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {units.map((u) => {
                        const meta = STATUS_META[u.status] || STATUS_META.masuk_lelang;
                        return (
                            <div key={u.id} className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-3">
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-2xs font-bold">{u.kode_unit}</span>
                                        <span className={`px-2 py-0.5 rounded-md text-3xs font-bold border ${meta.cls}`}>{meta.label}</span>
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-slate-900 text-sm truncate">{u.merek} {u.model}</h3>
                                        <p className="text-2xs text-slate-500">{u.jenis_perangkat}{u.batch_lelang ? ` · Batch: ${u.batch_lelang}` : ""}{u.serial_number ? ` · SN: ${u.serial_number}` : ""}</p>
                                    </div>
                                    {u.spesifikasi && <p className="text-2xs text-slate-600 bg-slate-50 p-2 rounded-xl border border-slate-100 line-clamp-2">{u.spesifikasi}</p>}
                                    <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                                        {u.total_hpp !== undefined && (
                                            <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                                                <p className="text-3xs text-slate-400 font-bold uppercase">Total HPP</p>
                                                <p className="font-mono font-bold text-slate-800">{formatRupiah(u.total_hpp)}</p>
                                            </div>
                                        )}
                                        <div className="p-2 rounded-lg bg-blue-50/70 border border-blue-100">
                                            <p className="text-3xs text-blue-600 font-bold uppercase">{u.status === "terjual" ? "Terjual" : "Target Jual"}</p>
                                            <p className="font-mono font-bold text-blue-800">{formatRupiah(u.status === "terjual" ? u.harga_terjual : u.harga_jual_target)}</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                                    {canManage && (
                                        <button type="button" onClick={() => openEdit(u)} className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer">
                                            <Edit3 className="w-3 h-3" /><span>Edit / Update</span>
                                        </button>
                                    )}
                                    {u.status === "terjual" && u.invoice_id ? (
                                        <button type="button" onClick={() => navigate(`/invoice/${u.invoice_id}`)} className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer">
                                            <CheckCircle2 className="w-3 h-3" /><span>Lihat Nota POS</span>
                                        </button>
                                    ) : canSell && u.status !== "kanibal_part" && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSellTarget(u);
                                                setSellForm({ customer_nama: "Walk-in Cash", customer_telepon: "", harga_terjual: u.harga_jual_target || "", metode_pembayaran: "Transfer Bank" });
                                            }}
                                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-2xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                            <ShoppingBag className="w-3 h-3" /><span>Jual ke POS</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Add / Edit Modal */}
            {modalOpen && (
                <div className="modal-shell z-[100]">
                    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setModalOpen(false)} />
                    <div className="modal-panel modal-surface max-w-xl z-10 flex flex-col max-h-[90dvh] overflow-hidden">
                        <div className="modal-header shrink-0 px-5 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                            <h3 className="font-bold text-slate-900 text-sm">{editingId ? "Edit Unit Lelang / Refurbish" : "Tambah Unit Lelang Baru"}</h3>
                            <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
                        </div>
                        <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                            <div className="modal-body overflow-y-auto flex-1 custom-scrollbar p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">Merek *</label>
                                    <input type="text" required value={form.merek} onChange={(e) => setForm({ ...form, merek: e.target.value })} placeholder="Lenovo / Dell / HP" className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">Model *</label>
                                    <input type="text" required value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="ThinkPad T14 Gen 2" className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">Batch Lelang</label>
                                    <input type="text" value={form.batch_lelang} onChange={(e) => setForm({ ...form, batch_lelang: e.target.value })} placeholder="Lelang Kantor Des 2026" className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">Status</label>
                                    <CustomSelect value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} label="Status">
                                        {Object.entries(STATUS_META).filter(([k]) => k !== "terjual").map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                                    </CustomSelect>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">Modal Beli Lelang (Rp)</label>
                                    <input type="number" min="0" value={form.harga_beli_lelang} onChange={(e) => setForm({ ...form, harga_beli_lelang: e.target.value })} className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl font-mono" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">Biaya Part Upgrade (RAM/SSD/Bat)</label>
                                    <input type="number" min="0" value={form.biaya_part_upgrade} onChange={(e) => setForm({ ...form, biaya_part_upgrade: e.target.value })} className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl font-mono" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">Biaya Jasa Internal (Rp)</label>
                                    <input type="number" min="0" value={form.biaya_jasa_internal} onChange={(e) => setForm({ ...form, biaya_jasa_internal: e.target.value })} className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl font-mono" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">Target Harga Jual (Rp)</label>
                                    <input type="number" min="0" value={form.harga_jual_target} onChange={(e) => setForm({ ...form, harga_jual_target: e.target.value })} className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-blue-700" />
                                </div>
                                <div className="sm:col-span-2">
                                    <label className="block font-bold text-slate-700 mb-1">Spesifikasi Akhir</label>
                                    <textarea rows={2} value={form.spesifikasi} onChange={(e) => setForm({ ...form, spesifikasi: e.target.value })} placeholder="i5 Gen 11, RAM 16GB, SSD NVMe 512GB, Baterai 90%..." className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl" />
                                </div>
                            </div>
                            <div className="modal-footer shrink-0 px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
                                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold cursor-pointer">Batal</button>
                                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer">{saving ? "Menyimpan..." : "Simpan Unit"}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* 1-Klik Jual ke Retail POS Modal */}
            {sellTarget && (
                <div className="modal-shell z-[100]">
                    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setSellTarget(null)} />
                    <div className="modal-panel modal-surface max-w-md z-10 flex flex-col overflow-hidden">
                        <div className="modal-header shrink-0 px-5 py-4 border-b border-slate-100 bg-emerald-50/70">
                            <h3 className="font-bold text-emerald-900 text-sm">Jual Unit {sellTarget.kode_unit} ke Retail POS</h3>
                            <p className="text-2xs text-emerald-700 mt-0.5">{sellTarget.merek} {sellTarget.model}</p>
                        </div>
                        <form onSubmit={handleSell} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                            <div className="modal-body p-5 space-y-3 text-xs">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">Nama Pembeli</label>
                                    <input type="text" required value={sellForm.customer_nama} onChange={(e) => setSellForm({ ...sellForm, customer_nama: e.target.value })} className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">No. WhatsApp (Opsional)</label>
                                    <input type="text" value={sellForm.customer_telepon} onChange={(e) => setSellForm({ ...sellForm, customer_telepon: e.target.value })} className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">Harga Jual Final (Rp) *</label>
                                    <input type="number" min="1" required value={sellForm.harga_terjual} onChange={(e) => setSellForm({ ...sellForm, harga_terjual: e.target.value })} className="w-full h-10 px-3 bg-slate-50 border border-emerald-300 rounded-xl font-mono font-bold text-sm" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">Metode Pembayaran</label>
                                    <CustomSelect value={sellForm.metode_pembayaran} onChange={(e) => setSellForm({ ...sellForm, metode_pembayaran: e.target.value })} label="Metode">
                                        <option value="Transfer Bank">Transfer Bank</option>
                                        <option value="Tunai">Tunai / Cash</option>
                                        <option value="QRIS">QRIS</option>
                                    </CustomSelect>
                                </div>
                            </div>
                            <div className="modal-footer shrink-0 px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
                                <button type="button" onClick={() => setSellTarget(null)} className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold cursor-pointer">Batal</button>
                                <button type="submit" disabled={selling} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">{selling ? "Memproses..." : "Terbitkan Nota POS"}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
