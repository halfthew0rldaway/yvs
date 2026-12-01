import { useState, useEffect } from "react";
import { ArrowLeft, BookOpen, Save, Globe, Lock, Wrench } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../services/api";
import { useAuth } from "../../hooks/useAuth";
import CustomSelect from "../../components/common/CustomSelect";

const KATEGORI_OPTIONS = [
    "Motherboard / Power",
    "Layar / Display",
    "Engsel / Casing",
    "Storage & OS",
    "Pembersihan & Pasta",
    "Audio & Port",
    "Baterai & Charger",
    "Printer & Peripheral",
    "Edukasi & Perawatan",
    "Lainnya"
];

const PERSONA_OPTIONS = [
    "Umum",
    "Pelajar & Mahasiswa",
    "Pekerja Kantoran",
    "Desainer & Kreator",
    "Gamer & Workstation",
    "Pengguna Printer & UMKM"
];

const DIFFICULTY_OPTIONS = ["Mudah", "Menengah", "Mahir"];

export default function RepairWikiModal({ isOpen, onClose, wikiToEdit = null, onSuccess }) {
    const { user, hasPermission } = useAuth();
    const canPublishPublic = Boolean(user?.is_super_admin || hasPermission("marketing.manage"));
    const isEdit = Boolean(wikiToEdit);

    const [formData, setFormData] = useState({
        judul: "",
        merek: "",
        model_seri: "",
        kategori: "Motherboard / Power",
        tingkat_kesulitan: "Menengah",
        estimasi_waktu: "1-2 Jam",
        tingkat_sukses: 95,
        komponen_terkait: "",
        gejala: "",
        penyebab: "",
        solusi_langkah: "",
        is_public: false,
        public_summary: "",
        target_persona: "Umum"
    });
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        window.scrollTo({ top: 0, behavior: "smooth" });
        if (wikiToEdit) {
            setFormData({
                judul: wikiToEdit.judul || "",
                merek: wikiToEdit.merek || "",
                model_seri: wikiToEdit.model_seri || "",
                kategori: wikiToEdit.kategori || "Motherboard / Power",
                tingkat_kesulitan: wikiToEdit.tingkat_kesulitan || "Menengah",
                estimasi_waktu: wikiToEdit.estimasi_waktu || "1-2 Jam",
                tingkat_sukses: wikiToEdit.tingkat_sukses || 95,
                komponen_terkait: wikiToEdit.komponen_terkait || "",
                gejala: wikiToEdit.gejala || "",
                penyebab: wikiToEdit.penyebab || "",
                solusi_langkah: wikiToEdit.solusi_langkah || "",
                is_public: Boolean(wikiToEdit.is_public),
                public_summary: wikiToEdit.public_summary || "",
                target_persona: wikiToEdit.target_persona || "Umum"
            });
        } else {
            setFormData({
                judul: "",
                merek: "",
                model_seri: "",
                kategori: "Motherboard / Power",
                tingkat_kesulitan: "Menengah",
                estimasi_waktu: "1-2 Jam",
                tingkat_sukses: 95,
                komponen_terkait: "",
                gejala: "",
                penyebab: "",
                solusi_langkah: "1. Bongkar unit dan lepas konektor baterai utama.\n2. Lakukan pengukuran tegangan pada jalur 19V/Vin.\n3. Periksa kondisi komponen terkait.\n4. Lakukan penggantian / perbaikan.\n5. Rakit kembali dan uji fungsionalitas.",
                is_public: false,
                public_summary: "",
                target_persona: "Umum"
            });
        }
    }, [wikiToEdit, isOpen]);

    if (!isOpen) return null;

    async function handleSubmit(e) {
        e.preventDefault();
        if (!formData.judul.trim() || !formData.gejala.trim() || !formData.solusi_langkah.trim()) {
            toast.error("Judul, Gejala, dan Langkah Solusi wajib diisi!");
            return;
        }

        const payload = { ...formData };
        if (!canPublishPublic) {
            delete payload.is_public;
        }

        try {
            setSubmitting(true);
            if (wikiToEdit) {
                await api.put(`/repair-wiki/${wikiToEdit.id}`, payload);
                toast.success("Panduan wiki berhasil diperbarui!");
            } else {
                await api.post("/repair-wiki", payload);
                toast.success("Panduan wiki berhasil disimpan!");
            }
            onSuccess();
            onClose();
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal menyimpan panduan wiki");
        } finally {
            setSubmitting(false);
        }
    }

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
                        <BookOpen className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
                            {isEdit ? "Edit Panduan Pustaka Hardware & Wiki" : "Tulis Panduan Pustaka Hardware & Wiki"}
                        </h2>
                        <p className="text-2xs sm:text-xs text-slate-500 truncate">
                            Dokumentasikan solusi teknis bengkel, perawatan printer, atau draft artikel edukasi Komputerawet.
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
                        form="wiki-editor-form"
                        disabled={submitting}
                        className="btn-primary h-9 px-4 text-xs inline-flex items-center gap-1.5"
                    >
                        <Save className="w-3.5 h-3.5" />
                        <span>{submitting ? "Menyimpan..." : isEdit ? "Simpan Perubahan" : "Simpan ke Pustaka Wiki"}</span>
                    </button>
                </div>
            </div>

            {/* Split-Pane Responsive Form Body */}
            <form
                id="wiki-editor-form"
                onSubmit={handleSubmit}
                className="flex-1 lg:min-h-0 grid grid-cols-1 lg:grid-cols-12 lg:overflow-hidden"
            >
                {/* Left Main Writing Canvas */}
                <div className="lg:col-span-8 p-4 sm:p-6 space-y-5 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain custom-scrollbar">
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                            Judul Masalah / Artikel <span className="text-rose-500">*</span>
                        </label>
                        <input
                            type="text"
                            required
                            placeholder="Contoh: Mengatasi Asus TUF FX505 Mati Total / Cara Merawat Printer Inkjet"
                            value={formData.judul}
                            onChange={(e) => setFormData({ ...formData, judul: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-semibold"
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                                Gejala / Konteks Utama <span className="text-rose-500">*</span>
                            </label>
                            <textarea
                                rows={4}
                                required
                                placeholder="Jelaskan gejala saat perangkat digunakan (e.g. lampu indikator mati, hasil cetak bergaris, suhu cepat panas)..."
                                value={formData.gejala}
                                onChange={(e) => setFormData({ ...formData, gejala: e.target.value })}
                                className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm leading-relaxed"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                                Akar Masalah / Penyebab (Opsional)
                            </label>
                            <textarea
                                rows={4}
                                placeholder="Jelaskan penyebab fisik/kelistrikan atau kebiasaan penggunaan yang memicu masalah..."
                                value={formData.penyebab}
                                onChange={(e) => setFormData({ ...formData, penyebab: e.target.value })}
                                className="w-full px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm leading-relaxed"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                            Langkah Solusi, Prosedur, atau Panduan Perawatan <span className="text-rose-500">*</span>
                        </label>
                        <textarea
                            rows={10}
                            required
                            placeholder="Tulis urutan langkah perbaikan atau panduan perawatan (1, 2, 3...) secara jelas..."
                            value={formData.solusi_langkah}
                            onChange={(e) => setFormData({ ...formData, solusi_langkah: e.target.value })}
                            className="w-full px-3.5 py-3 bg-slate-50/70 text-slate-900 font-mono text-xs sm:text-sm border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
                        />
                    </div>
                </div>

                {/* Right Metadata & Public Curation Rail */}
                <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200/80 bg-slate-50/50 p-4 sm:p-6 space-y-4 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain custom-scrollbar">
                    {/* Technical Metadata Card */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200/80 space-y-3.5">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                            <Wrench className="w-3.5 h-3.5 text-blue-600" />
                            <span>Spesifikasi &amp; Kategori</span>
                        </h3>

                        <div>
                            <label className="block text-2xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Kategori
                            </label>
                            <CustomSelect
                                value={formData.kategori}
                                onChange={(e) => setFormData({ ...formData, kategori: e.target.value })}
                                label="Pilih Kategori Wiki"
                            >
                                {KATEGORI_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>{opt}</option>
                                ))}
                            </CustomSelect>
                        </div>

                        <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-2xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                    Merek Perangkat
                                </label>
                                <input
                                    type="text"
                                    placeholder="Asus, Epson, Apple..."
                                    value={formData.merek}
                                    onChange={(e) => setFormData({ ...formData, merek: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs"
                                />
                            </div>
                            <div>
                                <label className="block text-2xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                    Seri / Model
                                </label>
                                <input
                                    type="text"
                                    placeholder="L3110, TUF FX505..."
                                    value={formData.model_seri}
                                    onChange={(e) => setFormData({ ...formData, model_seri: e.target.value })}
                                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                            <div className="col-span-3 sm:col-span-1 lg:col-span-3 xl:col-span-1">
                                <label className="block text-2xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                    Kesulitan
                                </label>
                                <CustomSelect
                                    value={formData.tingkat_kesulitan}
                                    onChange={(e) => setFormData({ ...formData, tingkat_kesulitan: e.target.value })}
                                    label="Tingkat Kesulitan"
                                >
                                    {DIFFICULTY_OPTIONS.map((opt) => (
                                        <option key={opt} value={opt}>{opt}</option>
                                    ))}
                                </CustomSelect>
                            </div>
                            <div className="col-span-2 sm:col-span-1 lg:col-span-2 xl:col-span-1">
                                <label className="block text-2xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                    Estimasi
                                </label>
                                <input
                                    type="text"
                                    placeholder="1-2 Jam"
                                    value={formData.estimasi_waktu}
                                    onChange={(e) => setFormData({ ...formData, estimasi_waktu: e.target.value })}
                                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs"
                                />
                            </div>
                            <div className="col-span-1">
                                <label className="block text-2xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                    Sukses %
                                </label>
                                <input
                                    type="number"
                                    min="10"
                                    max="100"
                                    value={formData.tingkat_sukses}
                                    onChange={(e) => setFormData({ ...formData, tingkat_sukses: Number(e.target.value) })}
                                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs tabular-nums"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-2xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Komponen / Sparepart Terkait (Internal)
                            </label>
                            <input
                                type="text"
                                placeholder="IC Power BQ24780S, Printhead, Pasta Thermal..."
                                value={formData.komponen_terkait}
                                onChange={(e) => setFormData({ ...formData, komponen_terkait: e.target.value })}
                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs font-mono"
                            />
                        </div>
                    </div>

                    {/* Public Curation Card */}
                    <div className="bg-white p-4 rounded-xl border border-slate-200/80 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${formData.is_public ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                                    {formData.is_public ? <Globe className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-800">
                                        Portal Pelanggan (`/tracking/panduan`)
                                    </p>
                                    <p className="text-2xs text-slate-500 mt-0.5 leading-relaxed">
                                        {canPublishPublic
                                            ? "Centang Terbitkan agar tayang di Panduan Awet (info internal tetap disembunyikan)."
                                            : "Draft internal — Admin/Pimpinan dapat menerbitkannya ke portal pelanggan."}
                                    </p>
                                </div>
                            </div>
                            {canPublishPublic && (
                                <label className="inline-flex items-center gap-1.5 shrink-0 cursor-pointer select-none pt-0.5">
                                    <input
                                        type="checkbox"
                                        checked={formData.is_public}
                                        onChange={(e) => setFormData({ ...formData, is_public: e.target.checked })}
                                        className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                    />
                                    <span className="text-xs font-semibold text-slate-700">Terbitkan</span>
                                </label>
                            )}
                        </div>

                        <div>
                            <label className="block text-2xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Tipe Pelanggan / Pembaca
                            </label>
                            <CustomSelect
                                value={formData.target_persona}
                                onChange={(e) => setFormData({ ...formData, target_persona: e.target.value })}
                                label="Pilih Tipe Pelanggan"
                            >
                                {PERSONA_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>{opt}</option>
                                ))}
                            </CustomSelect>
                        </div>

                        <div>
                            <label className="block text-2xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Ringkasan Singkat Publik (Opsional)
                            </label>
                            <textarea
                                rows={2}
                                maxLength={320}
                                placeholder="Ringkasan 1-2 kalimat yang tampil di kartu artikel & hasil pencarian Google..."
                                value={formData.public_summary}
                                onChange={(e) => setFormData({ ...formData, public_summary: e.target.value })}
                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs leading-relaxed"
                            />
                        </div>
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
                        <span>{submitting ? "Menyimpan..." : isEdit ? "Simpan Perubahan" : "Simpan ke Pustaka Wiki"}</span>
                    </button>
                </div>
            </form>
        </section>
    );
}
