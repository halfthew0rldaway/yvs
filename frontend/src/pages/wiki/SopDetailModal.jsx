import { useState } from "react";
import { 
    X, 
    BookOpen, 
    ShieldCheck, 
    CheckCircle2, 
    Users, 
    Printer, 
    Calendar, 
    Edit3, 
    Trash2,
    Tag, 
    Layers, 
    Sparkles, 
    AlertCircle 
} from "lucide-react";
import ConfirmModal from "../../components/ConfirmModal";

export default function SopDetailModal({ isOpen, onClose, sop, onEdit, onDelete, canModify = false }) {
    const [activeTab, setActiveTab] = useState("ringkas"); // "ringkas" | "lengkap"
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

    if (!isOpen || !sop) return null;

    const roleBadgeColors = {
        Semua: "bg-slate-100 text-slate-700 border-slate-200",
        Teknisi: "bg-amber-50 text-amber-700 border-amber-200",
        "Kepala Teknisi": "bg-indigo-50 text-indigo-700 border-indigo-200",
        Frontliner: "bg-sky-50 text-sky-700 border-sky-200",
        "Kepala Frontliner": "bg-violet-50 text-violet-700 border-violet-200",
        Admin: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };

    const handlePrint = () => {
        window.print();
    };

    return (
        <div className="modal-shell bg-slate-900/60 backdrop-blur-sm animate-fade-in">
            <div className="modal-panel modal-surface modal-sheet-enter max-w-3xl z-10">
                <div className="modal-grabber" />
                
                {/* Header Modal */}
                <div className="px-4 sm:px-6 py-3.5 sm:py-5 border-b border-slate-100 bg-slate-50/80">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 mb-2">
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-600 text-white shadow-2xs">
                                    {sop.kode}
                                </span>
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                                    {sop.kategori}
                                </span>
                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${roleBadgeColors[sop.target_role] || roleBadgeColors.Semua}`}>
                                    <Users className="w-3 h-3 mr-1" />
                                    <span>Untuk: {sop.target_role}</span>
                                </span>
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                                    v{sop.versi || "1.0"}
                                </span>
                            </div>
                            <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug break-words">
                                {sop.judul}
                            </h2>
                            <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                                {sop.ringkasan}
                            </p>
                        </div>

                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-xl transition-colors shrink-0"
                            title="Tutup Modal"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Mode Toggle: Ringkasan Cepat vs Panduan Lengkap */}
                    <div className="flex items-center gap-2 mt-4 pt-3 border-t border-slate-200/70">
                        <button
                            type="button"
                            onClick={() => setActiveTab("ringkas")}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                                activeTab === "ringkas"
                                    ? "bg-blue-600 text-white shadow-xs"
                                    : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
                            }`}
                        >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Poin Kunci Cepat</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab("lengkap")}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                                activeTab === "lengkap"
                                    ? "bg-blue-600 text-white shadow-xs"
                                    : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
                            }`}
                        >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>Prosedur Lengkap Bertahap</span>
                        </button>
                    </div>
                </div>

                {/* Body Content */}
                <div className="modal-body space-y-4 sm:space-y-5">
                    {activeTab === "ringkas" ? (
                        <div className="space-y-4">
                            <div className="bg-blue-50/60 p-5 rounded-2xl border border-blue-100/90">
                                <div className="flex items-center gap-2 text-blue-900 font-bold text-sm mb-3">
                                    <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                                    <span>Checklist Inti (Wajib Diingat & Dijalankan)</span>
                                </div>
                                {sop.poin_kunci_list && sop.poin_kunci_list.length > 0 ? (
                                    <ul className="space-y-2.5">
                                        {sop.poin_kunci_list.map((point, idx) => (
                                            <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed bg-white/90 p-3.5 rounded-xl border border-blue-100 shadow-2xs">
                                                <div className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                </div>
                                                <span className="font-medium text-slate-800 break-words">{point}</span>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="text-xs text-slate-500 italic">Belum ada poin ringkas terdaftar untuk SOP ini.</p>
                                )}
                            </div>

                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 flex items-center justify-between">
                                <div className="text-xs text-slate-500">
                                    Butuh panduan teknis mendalam dan pasal lengkap?
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab("lengkap")}
                                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                                >
                                    Buka Prosedur Lengkap &rarr;
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="prose prose-slate max-w-none text-xs sm:text-sm text-slate-700 leading-relaxed space-y-4">
                            <div className="whitespace-pre-wrap font-sans bg-slate-50/80 p-5 rounded-2xl border border-slate-200/80 break-words">
                                {sop.konten}
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer Actions */}
                <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                    <div className="text-2xs text-slate-400 flex items-center gap-1.5 font-medium">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Dokumen Resmi YVS Computer</span>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={handlePrint}
                            className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                        >
                            <Printer className="w-3.5 h-3.5 text-slate-500" />
                            <span>Cetak SOP</span>
                        </button>
                        {canModify && onEdit && (
                            <button
                                type="button"
                                onClick={() => onEdit(sop)}
                                className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                            >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit SOP</span>
                            </button>
                        )}
                        {canModify && onDelete && (
                            <button
                                type="button"
                                onClick={() => setShowDeleteConfirm(true)}
                                className="px-3.5 py-2 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                            >
                                <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                <span>Hapus</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                        >
                            Tutup
                        </button>
                    </div>
                </div>

            </div>

            <ConfirmModal
                isOpen={showDeleteConfirm}
                title="Hapus Dokumen SOP"
                message={`Apakah Anda yakin ingin menghapus dokumen SOP [${sop.kode}] "${sop.judul}"? Tindakan ini tercatat di Audit Log dan tidak dapat dibatalkan.`}
                confirmText="Hapus SOP"
                cancelText="Batal"
                isDanger={true}
                onConfirm={() => {
                    setShowDeleteConfirm(false);
                    onDelete(sop.id);
                }}
                onCancel={() => setShowDeleteConfirm(false)}
            />
        </div>
    );
}
