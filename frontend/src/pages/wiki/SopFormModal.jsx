import { useState, useEffect } from "react";
import { ArrowLeft, ShieldCheck, Save, Plus, Trash2, CheckCircle2, FileText } from "lucide-react";
import api from "../../services/api";
import toast from "react-hot-toast";
import CustomSelect from "../../components/common/CustomSelect";

const KATEGORI_OPTIONS = [
    "Operasional Toko",
    "Teknisi & QC",
    "Frontliner & CS",
    "Keselamatan & K3",
    "Manajemen & Finance"
];

const ROLE_OPTIONS = ["Semua", "Teknisi", "Kepala Teknisi", "Frontliner", "Kepala Frontliner", "Admin"];

export default function SopFormModal({ isOpen, onClose, sopToEdit, onSuccess }) {
    const isEdit = Boolean(sopToEdit);

    const [kode, setKode] = useState("");
    const [judul, setJudul] = useState("");
    const [kategori, setKategori] = useState("Operasional Toko");
    const [targetRole, setTargetRole] = useState("Semua");
    const [ringkasan, setRingkasan] = useState("");
    const [konten, setKonten] = useState("");
    const [poinKunciList, setPoinKunciList] = useState([""]);
    const [versi, setVersi] = useState("1.0");
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        window.scrollTo({ top: 0, behavior: "smooth" });
        if (sopToEdit) {
            setKode(sopToEdit.kode || "");
            setJudul(sopToEdit.judul || "");
            setKategori(sopToEdit.kategori || "Operasional Toko");
            setTargetRole(sopToEdit.target_role || "Semua");
            setRingkasan(sopToEdit.ringkasan || "");
            setKonten(sopToEdit.konten || "");
            setVersi(sopToEdit.versi || "1.0");

            if (Array.isArray(sopToEdit.poin_kunci_list) && sopToEdit.poin_kunci_list.length > 0) {
                setPoinKunciList(sopToEdit.poin_kunci_list);
            } else if (sopToEdit.poin_kunci) {
                try {
                    const parsed = JSON.parse(sopToEdit.poin_kunci);
                    setPoinKunciList(Array.isArray(parsed) && parsed.length ? parsed : [""]);
                } catch {
                    const lines = sopToEdit.poin_kunci.split("\n").filter(Boolean);
                    setPoinKunciList(lines.length ? lines : [""]);
                }
            } else {
                setPoinKunciList([""]);
            }
        } else {
            setKode("");
            setJudul("");
            setKategori("Operasional Toko");
            setTargetRole("Semua");
            setRingkasan("");
            setKonten("");
            setPoinKunciList([""]);
            setVersi("1.0");
        }
    }, [sopToEdit, isOpen]);

    if (!isOpen) return null;

    const handleAddPoint = () => setPoinKunciList((prev) => [...prev, ""]);
    const handlePointChange = (idx, value) => {
        setPoinKunciList((prev) => prev.map((item, i) => (i === idx ? value : item)));
    };
    const handleRemovePoint = (idx) => {
        setPoinKunciList((prev) => prev.filter((_, i) => i !== idx));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!kode.trim() || !judul.trim() || !ringkasan.trim() || !konten.trim()) {
            toast.error("Kode, Judul, Ringkasan, dan Konten SOP wajib diisi");
            return;
        }

        try {
            setSubmitting(true);
            const filteredPoints = poinKunciList.map((p) => p.trim()).filter(Boolean);

            const payload = {
                kode: kode.trim().toUpperCase(),
                judul: judul.trim(),
                kategori,
                target_role: targetRole,
                ringkasan: ringkasan.trim(),
                konten: konten.trim(),
                poin_kunci: filteredPoints,
                versi: versi.trim() || "1.0"
            };

            if (isEdit) {
                await api.put(`/sop/${sopToEdit.id}`, payload);
                toast.success("Dokumen SOP berhasil diperbarui");
            } else {
                await api.post("/sop", payload);
                toast.success("Dokumen SOP baru berhasil dibuat");
            }

            onSuccess();
            onClose();
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal menyimpan SOP");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <section className="lg:h-[calc(100dvh-7.25rem)] lg:min-h-[580px] flex flex-col lg:overflow-hidden bg-white rounded-2xl border border-slate-200/90 shadow-xs">
            {/* Pinned Editor Top Bar */}
            <div className="shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200/80 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        <span className="hidden xs:inline">Kembali</span>
                    </button>
                    <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 hidden sm:flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
                            {isEdit ? `Edit Dokumen SOP · ${sopToEdit.kode}` : "Tulis Dokumen SOP Baru"}
                        </h2>
                        <p className="text-2xs sm:text-xs text-slate-500 truncate">
                            Format standar operasional untuk pedoman kerja &amp; onboarding tim YVS Computer.
                        </p>
                    </div>
                </div>

                <div className="hidden lg:flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        className="btn-secondary h-9 px-4 text-xs"
                    >
                        Batal
                    </button>
                    <button
                        type="submit"
                        form="sop-editor-form"
                        disabled={submitting}
                        className="btn-primary h-9 px-4 text-xs inline-flex items-center gap-1.5"
                    >
                        <Save className="w-3.5 h-3.5" />
                        <span>{submitting ? "Menyimpan..." : isEdit ? "Simpan Perubahan" : "Terbitkan SOP"}</span>
                    </button>
                </div>
            </div>

            {/* Split-Pane Responsive Form Body */}
            <form
                id="sop-editor-form"
                onSubmit={handleSubmit}
                className="flex-1 lg:min-h-0 grid grid-cols-1 lg:grid-cols-12 lg:overflow-hidden"
            >
                {/* Left Main Writing Canvas */}
                <div className="lg:col-span-8 p-4 sm:p-6 space-y-5 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain custom-scrollbar">
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Judul SOP <span className="text-rose-500">*</span>
                        </label>
                        <input
                            type="text"
                            placeholder="Contoh: SOP Grooming & Standar Penerimaan Unit Pelanggan"
                            value={judul}
                            onChange={(e) => setJudul(e.target.value)}
                            className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                            required
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Ringkasan Singkat (1–2 Kalimat) <span className="text-rose-500">*</span>
                        </label>
                        <textarea
                            rows={2}
                            placeholder="Tuliskan tujuan dan esensi SOP secara ringkas agar cepat dipahami seluruh tim..."
                            value={ringkasan}
                            onChange={(e) => setRingkasan(e.target.value)}
                            className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                            required
                        />
                    </div>

                    {/* Poin Kunci / Quick Glance */}
                    <div className="bg-slate-50/80 p-4 rounded-xl border border-slate-200/80 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                <span>Poin Kunci / Quick Glance (Checklist Cepat Tim)</span>
                            </label>
                            <button
                                type="button"
                                onClick={handleAddPoint}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-blue-600 hover:bg-blue-50 text-xs font-semibold cursor-pointer transition-colors"
                            >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Tambah Poin</span>
                            </button>
                        </div>

                        <div className="space-y-2">
                            {poinKunciList.map((point, idx) => (
                                <div key={idx} className="flex items-center gap-2">
                                    <span className="w-5 text-2xs font-bold text-slate-400 text-center font-mono shrink-0">
                                        {idx + 1}.
                                    </span>
                                    <input
                                        type="text"
                                        placeholder="Poin penting yang wajib ditaati..."
                                        value={point}
                                        onChange={(e) => handlePointChange(idx, e.target.value)}
                                        className="flex-1 min-w-0 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                                    />
                                    {poinKunciList.length > 1 && (
                                        <button
                                            type="button"
                                            onClick={() => handleRemovePoint(idx)}
                                            aria-label="Hapus poin"
                                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer shrink-0"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Prosedur Lengkap Bertahap <span className="text-rose-500">*</span>
                        </label>
                        <textarea
                            rows={11}
                            placeholder="Tuliskan bab, alur pengerjaan, aturan teknis, dan standar penyelesaian secara terstruktur..."
                            value={konten}
                            onChange={(e) => setKonten(e.target.value)}
                            className="w-full px-3.5 py-3 bg-slate-50/70 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all leading-relaxed"
                            required
                        />
                    </div>
                </div>

                {/* Right Metadata Rail */}
                <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200/80 bg-slate-50/50 p-4 sm:p-6 space-y-4 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain custom-scrollbar">
                    <div className="bg-white p-4 rounded-xl border border-slate-200/80 space-y-3.5">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-blue-600" />
                            <span>Identitas &amp; Klasifikasi SOP</span>
                        </h3>

                        <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Kode SOP <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    placeholder="SOP-OPS-004"
                                    value={kode}
                                    onChange={(e) => setKode(e.target.value)}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono font-semibold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 uppercase"
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Versi Dokumen
                                </label>
                                <input
                                    type="text"
                                    placeholder="1.0"
                                    value={versi}
                                    onChange={(e) => setVersi(e.target.value)}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Kategori SOP
                            </label>
                            <CustomSelect
                                value={kategori}
                                onChange={(e) => setKategori(e.target.value)}
                                label="Pilih Kategori SOP"
                            >
                                {KATEGORI_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>{opt}</option>
                                ))}
                            </CustomSelect>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Target Divisi / Role
                            </label>
                            <CustomSelect
                                value={targetRole}
                                onChange={(e) => setTargetRole(e.target.value)}
                                label="Pilih Target Role"
                            >
                                {ROLE_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>{opt}</option>
                                ))}
                            </CustomSelect>
                        </div>
                    </div>

                    <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200/70 space-y-1.5 text-xs text-slate-700">
                        <p className="font-bold text-blue-900">Tips Penulisan SOP Kolaboratif</p>
                        <p className="leading-relaxed text-slate-600">
                            Gunakan penomoran langkah yang jelas dan isi 3–5 <strong>Poin Kunci</strong> agar calon teknisi atau staf baru bisa langsung memahami aturan inti dalam 30 detik.
                        </p>
                    </div>
                </aside>

                {/* Mobile Sticky Submit Bar */}
                <div className="lg:hidden sticky bottom-0 inset-x-0 px-4 py-3 bg-white/95 backdrop-blur-sm border-t border-slate-200 flex items-center justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        className="btn-secondary flex-1 sm:flex-none h-10 px-4 text-xs"
                    >
                        Batal
                    </button>
                    <button
                        type="submit"
                        disabled={submitting}
                        className="btn-primary flex-1 sm:flex-none h-10 px-4 text-xs inline-flex items-center justify-center gap-1.5"
                    >
                        <Save className="w-3.5 h-3.5" />
                        <span>{submitting ? "Menyimpan..." : isEdit ? "Simpan Perubahan" : "Terbitkan SOP"}</span>
                    </button>
                </div>
            </form>
        </section>
    );
}
