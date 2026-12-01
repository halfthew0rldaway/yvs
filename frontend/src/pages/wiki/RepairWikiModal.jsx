import { useState, useEffect } from "react";
import { X, BookOpen, Save, Globe, Lock } from "lucide-react";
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
        <div className="modal-shell bg-slate-900/60 backdrop-blur-sm animate-fade-in">
            <div className="modal-panel modal-surface modal-sheet-enter max-w-3xl z-10">
                <div className="modal-grabber" />
                
                {/* Header */}
                <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 bg-slate-50/80 gap-2">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shadow-xs">
                            <BookOpen className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="font-semibold text-slate-800 text-base">
                                {wikiToEdit ? "Edit Panduan Wiki Reparasi" : "Tulis Panduan Wiki Reparasi Baru"}
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Dokumentasikan solusi kerusakan perangkat agar teknisi lain dapat menyelesaikannya lebih cepat.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-xl transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="modal-body space-y-3.5 sm:space-y-4 text-xs sm:text-sm">
                    {/* Judul Panduan */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                            Judul Masalah / Solusi <span className="text-rose-500">*</span>
                        </label>
                        <input
                            type="text"
                            required
                            placeholder="Contoh: Mengatasi Asus TUF FX505 Mati Total Konslet Jalur 19V"
                            value={formData.judul}
                            onChange={(e) => setFormData({ ...formData, judul: e.target.value })}
                            className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-medium"
                        />
                    </div>

                    {/* Merek & Seri Model */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Merek Perangkat
                            </label>
                            <input
                                type="text"
                                placeholder="Contoh: Asus, Lenovo, Apple, Acer"
                                value={formData.merek}
                                onChange={(e) => setFormData({ ...formData, merek: e.target.value })}
                                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Seri / Model Perangkat
                            </label>
                            <input
                                type="text"
                                placeholder="Contoh: TUF FX505, Legion Y540, MacBook Air M1"
                                value={formData.model_seri}
                                onChange={(e) => setFormData({ ...formData, model_seri: e.target.value })}
                                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                            />
                        </div>
                    </div>

                    {/* Kategori, Kesulitan, Estimasi & Sukses Rate */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Kategori
                            </label>
                            <CustomSelect
                                value={formData.kategori}
                                onChange={(e) => setFormData({ ...formData, kategori: e.target.value })}
                                label="Pilih Kategori Wiki"
                            >
                                {KATEGORI_OPTIONS.map(opt => (
                                    <option key={opt} value={opt}>{opt}</option>
                                ))}
                            </CustomSelect>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Tingkat Kesulitan
                            </label>
                            <CustomSelect
                                value={formData.tingkat_kesulitan}
                                onChange={(e) => setFormData({ ...formData, tingkat_kesulitan: e.target.value })}
                                label="Pilih Tingkat Kesulitan"
                            >
                                {DIFFICULTY_OPTIONS.map(opt => (
                                    <option key={opt} value={opt}>{opt}</option>
                                ))}
                            </CustomSelect>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Estimasi Waktu
                            </label>
                            <input
                                type="text"
                                placeholder="Contoh: 1-2 Jam"
                                value={formData.estimasi_waktu}
                                onChange={(e) => setFormData({ ...formData, estimasi_waktu: e.target.value })}
                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Sukses Rate (%)
                            </label>
                            <input
                                type="number"
                                min="10"
                                max="100"
                                value={formData.tingkat_sukses}
                                onChange={(e) => setFormData({ ...formData, tingkat_sukses: Number(e.target.value) })}
                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs"
                            />
                        </div>
                    </div>

                    {/* Komponen / IC Terkait */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                            Komponen / Sparepart Terkait (Opsional)
                        </label>
                        <input
                            type="text"
                            placeholder="Contoh: IC Power BQ24780S, Kapasitor SMD 10uF 25V, MOSFET AON7408"
                            value={formData.komponen_terkait}
                            onChange={(e) => setFormData({ ...formData, komponen_terkait: e.target.value })}
                            className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs font-mono"
                        />
                    </div>

                    {/* Gejala Kerusakan */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                            Gejala Kerusakan <span className="text-rose-500">*</span>
                        </label>
                        <textarea
                            rows={3}
                            required
                            placeholder="Jelaskan apa yang terjadi saat laptop dinyalakan (e.g. Lampu indikator mati, tidak merespon saat tombol ditekan, ada bunyi klik perlahan)..."
                            value={formData.gejala}
                            onChange={(e) => setFormData({ ...formData, gejala: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs leading-relaxed"
                        />
                    </div>

                    {/* Akar Penyebab */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                            Akar Masalah / Penyebab (Opsional)
                        </label>
                        <textarea
                            rows={2}
                            placeholder="Penyebab kerusakan fisik atau kelistrikan (e.g. Kapasitor decoupling short akibat overheating atau lonjakan voltase adaptor)..."
                            value={formData.penyebab}
                            onChange={(e) => setFormData({ ...formData, penyebab: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs leading-relaxed"
                        />
                    </div>

                    {/* Langkah Solusi Pengerjaan */}
                    <div>
                        <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                            Langkah-Langkah Solusi & Prosedur Pengerjaan <span className="text-rose-500">*</span>
                        </label>
                        <textarea
                            rows={6}
                            required
                            placeholder="Tulis urutan langkah perbaikan (1, 2, 3...) beserta poin pemeriksaan voltase dan trik khusus..."
                            value={formData.solusi_langkah}
                            onChange={(e) => setFormData({ ...formData, solusi_langkah: e.target.value })}
                            className="w-full px-3.5 py-2.5 bg-slate-50 text-slate-900 font-mono text-xs border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
                        />
                    </div>

                    {/* Kurasi Publikasi Portal Pelanggan (Komputerawet) */}
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${formData.is_public ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>
                                    {formData.is_public ? <Globe className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                                </div>
                                <div>
                                    <p className="text-xs font-bold text-slate-800">
                                        Kurasi Portal Pelanggan (`/tracking/panduan`)
                                    </p>
                                    <p className="text-2xs text-slate-500 mt-0.5 leading-relaxed">
                                        {canPublishPublic
                                            ? "Aktifkan bila artikel ini layak tayang untuk edukasi pelanggan & SEO Komputerawet (rahasia internal tetap disembunyikan)."
                                            : "Isi target tipe pelanggan & ringkasan sebagai draft. Admin atau Pimpinan dapat menerbitkannya ke portal pelanggan."}
                                    </p>
                                </div>
                            </div>
                            {canPublishPublic && (
                                <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer select-none pt-0.5">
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

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                                <input
                                    type="text"
                                    maxLength={320}
                                    placeholder="Ringkasan 1-2 kalimat untuk kartu artikel & Google..."
                                    value={formData.public_summary}
                                    onChange={(e) => setFormData({ ...formData, public_summary: e.target.value })}
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Footer Buttons */}
                    <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={onClose}
                            className="btn-secondary h-8.5 px-3.5 text-xs"
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            disabled={submitting}
                            className="btn-primary h-8.5 px-4 text-xs flex items-center gap-1.5"
                        >
                            <Save className="w-3.5 h-3.5" />
                            <span>{submitting ? "Menyimpan..." : "Simpan ke Pustaka Wiki"}</span>
                        </button>
                    </div>
                </form>

            </div>
        </div>
    );
}
