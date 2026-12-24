import { useState, useEffect } from "react";
import { X, QrCode, Search, ClipboardCheck, Trash2, CheckCircle2, AlertTriangle } from "lucide-react";
import toast from "react-hot-toast";
import api from "../services/api";
import CameraScannerModal from "./CameraScannerModal";

function formatRupiah(num) {
    return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(num || 0);
}

export default function StockOpnameModal({ isOpen, onClose, onSuccess }) {
    const [items, setItems] = useState([]);
    const [search, setSearch] = useState("");
    const [results, setResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const [catatan, setCatatan] = useState("");
    const [isScannerOpen, setIsScannerOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen || !search.trim()) {
            setResults([]);
            return;
        }
        let active = true;
        const timer = setTimeout(() => {
            setSearching(true);
            api.get("/sparepart", { params: { search: search.trim(), page: 1, limit: 12 } })
                .then((res) => {
                    if (!active) return;
                    const list = Array.isArray(res.data?.data) ? res.data.data : Array.isArray(res.data) ? res.data : [];
                    setResults(list);
                })
                .catch(() => {
                    if (active) setResults([]);
                })
                .finally(() => {
                    if (active) setSearching(false);
                });
        }, 250);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [search, isOpen]);

    if (!isOpen) return null;

    function addPartToOpname(part) {
        setItems((prev) => {
            const idx = prev.findIndex((i) => i.sparepart_id === part.id);
            if (idx >= 0) {
                const next = [...prev];
                next[idx] = { ...next[idx], stok_fisik: Number(next[idx].stok_fisik || 0) + 1 };
                return next;
            }
            return [
                {
                    sparepart_id: part.id,
                    nama: part.nama,
                    lokasi_rak: part.lokasi_rak || "PUSAT",
                    stok_sistem: Number(part.stok || 0),
                    stok_fisik: Number(part.stok || 0),
                    harga_beli: Number(part.harga_beli || 0),
                    catatan: "",
                },
                ...prev,
            ];
        });
        setSearch("");
        setResults([]);
    }

    async function handleQrScan(rawCode) {
        setIsScannerOpen(false);
        const clean = String(rawCode || "").trim();
        if (!clean) return;
        const idMatch = clean.match(/^(?:SP[-_]?)?(\d+)$/i);
        try {
            if (idMatch) {
                const res = await api.get(`/sparepart/${idMatch[1]}`);
                if (res.data?.id) {
                    addPartToOpname(res.data);
                    toast.success(`Item terdeteksi: ${res.data.nama}`);
                    return;
                }
            }
            const res = await api.get("/sparepart", { params: { search: clean, page: 1, limit: 5 } });
            const list = Array.isArray(res.data?.data) ? res.data.data : Array.isArray(res.data) ? res.data : [];
            if (list.length > 0) {
                addPartToOpname(list[0]);
                toast.success(`Item terdeteksi: ${list[0].nama}`);
            } else {
                toast.error(`Kode "${clean}" tidak ditemukan di katalog stok.`);
            }
        } catch {
            toast.error(`Gagal memindai kode "${clean}".`);
        }
    }

    const totalSelisihUnit = items.reduce((s, it) => s + (Number(it.stok_fisik || 0) - Number(it.stok_sistem || 0)), 0);
    const totalSelisihHpp = items.reduce((s, it) => s + (Number(it.stok_fisik || 0) - Number(it.stok_sistem || 0)) * Number(it.harga_beli || 0), 0);
    const changedCount = items.filter((it) => Number(it.stok_fisik || 0) !== Number(it.stok_sistem || 0)).length;

    async function handleCommit(e) {
        e.preventDefault();
        if (items.length === 0) {
            toast.error("Scan atau tambahkan minimal 1 item untuk Stock Opname.");
            return;
        }
        setSubmitting(true);
        try {
            const res = await api.post("/sparepart/opname/commit", {
                catatan: catatan.trim(),
                items: items.map((it) => ({
                    sparepart_id: it.sparepart_id,
                    stok_fisik: Math.max(0, parseInt(it.stok_fisik, 10) || 0),
                    catatan: it.catatan.trim(),
                })),
            });
            toast.success(res.data?.message || "Stock Opname berhasil disimpan!");
            setItems([]);
            setCatatan("");
            onSuccess?.();
            onClose();
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal menyimpan hasil Stock Opname");
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <div className="modal-shell z-[100]">
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => !submitting && onClose()} />
            <div className="modal-panel modal-surface max-w-3xl z-10 flex flex-col max-h-[92dvh] overflow-hidden">
                <div className="modal-grabber shrink-0" />

                <div className="modal-header shrink-0 px-5 py-4 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                            <ClipboardCheck className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-base font-bold text-slate-900">Stock Opname Mobile (QR &amp; Audit Fisik)</h3>
                            <p className="text-xs text-slate-500">Scan QR stiker NIIMBOT atau cari barang, input stok fisik, dan sesuaikan selisih secara atomik</p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-xl cursor-pointer">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <form onSubmit={handleCommit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                    <div className="modal-body overflow-y-auto flex-1 custom-scrollbar p-5 space-y-4">
                        {/* Search + Scan Bar */}
                        <div className="flex flex-col sm:flex-row gap-2">
                            <div className="relative flex-1">
                                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Cari nama barang, merek, atau kode untuk dicek..."
                                    className="w-full h-10 pl-10 pr-4 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-blue-500 outline-none"
                                />
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsScannerOpen(true)}
                                className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                            >
                                <QrCode className="w-4 h-4" />
                                <span>Scan QR Rak/Barang</span>
                            </button>
                        </div>

                        {searching && <p className="text-2xs text-slate-400">Mencari di katalog gudang...</p>}
                        {results.length > 0 && (
                            <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white shadow-sm custom-scrollbar">
                                {results.map((p) => (
                                    <button
                                        key={p.id}
                                        type="button"
                                        onClick={() => addPartToOpname(p)}
                                        className="w-full px-3.5 py-2 text-left hover:bg-blue-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                                    >
                                        <div className="min-w-0">
                                            <p className="font-bold text-slate-900 truncate">{p.nama}</p>
                                            <p className="text-2xs text-slate-500">Rak: {p.lokasi_rak || "PUSAT"} · Sistem: <strong>{p.stok}</strong></p>
                                        </div>
                                        <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-bold text-2xs shrink-0">+ Pilih</span>
                                    </button>
                                ))}
                            </div>
                        )}

                        {/* Opname Summary Strip */}
                        {items.length > 0 && (
                            <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                                <div className="min-w-0">
                                    <p className="text-2xs text-slate-500 font-semibold truncate">Item Dicek</p>
                                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900 truncate">{items.length} <span className="font-normal text-2xs text-slate-500">({changedCount})</span></p>
                                </div>
                                <div className="min-w-0">
                                    <p className="text-2xs text-slate-500 font-semibold truncate">Selisih Unit</p>
                                    <p className={`text-sm font-bold font-mono tabular-nums truncate ${totalSelisihUnit === 0 ? "text-emerald-600" : totalSelisihUnit > 0 ? "text-blue-600" : "text-rose-600"}`}>
                                        {totalSelisihUnit > 0 ? `+${totalSelisihUnit}` : totalSelisihUnit}
                                    </p>
                                </div>
                                <div className="min-w-0">
                                    <p className="text-2xs text-slate-500 font-semibold truncate">Dampak HPP</p>
                                    <p className={`text-sm font-bold font-mono tabular-nums truncate ${totalSelisihHpp === 0 ? "text-emerald-600" : totalSelisihHpp > 0 ? "text-blue-600" : "text-rose-600"}`}>
                                        {totalSelisihHpp > 0 ? `+${formatRupiah(totalSelisihHpp)}` : formatRupiah(totalSelisihHpp)}
                                    </p>
                                </div>
                            </div>
                        )}

                        {/* Opname Items List */}
                        {items.length === 0 ? (
                            <div className="py-10 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 text-slate-500 text-xs space-y-1.5">
                                <QrCode className="w-8 h-8 text-slate-300 mx-auto" />
                                <p className="font-semibold text-slate-700">Belum ada item dalam sesi opname</p>
                                <p>Scan QR stiker barang atau cari di kotak pencarian di atas.</p>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {items.map((it, idx) => {
                                    const diff = Number(it.stok_fisik || 0) - Number(it.stok_sistem || 0);
                                    return (
                                        <div key={it.sparepart_id} className="p-3 rounded-xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                            <div className="min-w-0 flex-1">
                                                <p className="font-bold text-xs text-slate-900 truncate">{it.nama}</p>
                                                <p className="text-2xs text-slate-500 mt-0.5">
                                                    Rak: <strong>{it.lokasi_rak}</strong> · Stok Sistem: <strong className="font-mono text-slate-800">{it.stok_sistem}</strong>
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <div className="text-right">
                                                    <label className="block text-3xs font-bold text-slate-400 uppercase">Stok Fisik</label>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        value={it.stok_fisik}
                                                        onChange={(e) => {
                                                            const next = [...items];
                                                            next[idx] = { ...next[idx], stok_fisik: Math.max(0, parseInt(e.target.value, 10) || 0) };
                                                            setItems(next);
                                                        }}
                                                        className="w-20 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-bold text-center text-slate-900"
                                                    />
                                                </div>
                                                <span className={`px-2 py-1 rounded-lg text-2xs font-mono font-bold border min-w-[54px] text-center ${
                                                    diff === 0
                                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                        : diff > 0
                                                        ? "bg-blue-50 text-blue-700 border-blue-200"
                                                        : "bg-rose-50 text-rose-700 border-rose-200"
                                                }`}>
                                                    {diff === 0 ? "OK" : diff > 0 ? `+${diff}` : diff}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                                                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                                                    title="Hapus dari daftar"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Sesi Opname (Opsional)</label>
                            <input
                                type="text"
                                value={catatan}
                                onChange={(e) => setCatatan(e.target.value)}
                                placeholder="Contoh: Audit stok akhir bulan Rak PUSAT"
                                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
                            />
                        </div>
                    </div>

                    <div className="modal-footer shrink-0 px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
                        <span className="text-2xs text-slate-500 inline-flex items-center gap-1">
                            {changedCount > 0 ? <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                            <span>{changedCount > 0 ? `${changedCount} item akan disesuaikan & dicatat ke log.` : "Semua item sesuai stok sistem."}</span>
                        </span>
                        <div className="flex items-center gap-2">
                            <button type="button" disabled={submitting} onClick={onClose} className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer">
                                Batal
                            </button>
                            <button type="submit" disabled={submitting || items.length === 0} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
                                {submitting ? "Menyimpan..." : "Simpan Hasil Opname"}
                            </button>
                        </div>
                    </div>
                </form>
            </div>

            <CameraScannerModal
                isOpen={isScannerOpen}
                onClose={() => setIsScannerOpen(false)}
                onScan={handleQrScan}
                title="Scan QR Label Barang Stock Opname"
                subtitle="Arahkan kamera ke stiker QR NIIMBOT atau barcode sparepart"
            />
        </div>
    );
}
