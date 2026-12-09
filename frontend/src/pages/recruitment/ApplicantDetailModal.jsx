import { useState, useEffect } from "react";
import {
    X,
    Phone,
    Mail,
    GraduationCap,
    Briefcase,
    ExternalLink,
    Award,
    Save,
    CheckCircle2,
    UserCheck,
    Calendar,
    MapPin,
    Compass,
    Trash2,
    ShieldAlert
} from "lucide-react";
import api from "../../services/api";
import toast from "react-hot-toast";
import ConfirmModal from "../../components/ConfirmModal";
import { RECRUITMENT_SOURCES } from "./jobPresets";
import { toInterviewInput, formatInterview, safeRecruitmentUrl } from "./recruitmentUtils";
import { formatExternalHost } from "../../utils/urlUtils";

const STATUS_OPTIONS = [
    "Baru Masuk",
    "Screening",
    "Tes Logika & Teknis",
    "Wawancara / Trial",
    "Diterima",
    "Ditolak"
];

const STATUS_COLORS = {
    "Baru Masuk": "bg-slate-100 text-slate-700 border-slate-200",
    "Screening": "bg-blue-50 text-blue-700 border-blue-200",
    "Tes Logika & Teknis": "bg-amber-50 text-amber-700 border-amber-200",
    "Wawancara / Trial": "bg-sky-50 text-sky-700 border-sky-200",
    "Diterima": "bg-emerald-50 text-emerald-700 border-emerald-200",
    "Ditolak": "bg-rose-50 text-rose-700 border-rose-200",
};

export default function ApplicantDetailModal({
    isOpen,
    onClose,
    applicant,
    canManage = false,
    canHire = false,
    onUpdate,
    onOpenHireModal
}) {
    const [status, setStatus] = useState("Baru Masuk");
    const [sumberLamaran, setSumberLamaran] = useState("Walk-in");
    const [skorLogika, setSkorLogika] = useState(0);
    const [skorTeknis, setSkorTeknis] = useState(0);
    const [skorAttitude, setSkorAttitude] = useState(0);
    const [skorSop, setSkorSop] = useState(0);
    const [catatan, setCatatan] = useState("");
    const [interviewAtInput, setInterviewAtInput] = useState("");
    const [interviewLocation, setInterviewLocation] = useState("");
    const [saving, setSaving] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deleting, setDeleting] = useState(false);

    useEffect(() => {
        if (applicant) {
            setStatus(applicant.status || "Baru Masuk");
            setSumberLamaran(applicant.sumber_lamaran || "Walk-in");
            setSkorLogika(applicant.skor_logika || 0);
            setSkorTeknis(applicant.skor_teknis || 0);
            setSkorAttitude(applicant.skor_attitude || 0);
            setSkorSop(applicant.skor_sop || 0);
            setCatatan(applicant.catatan_evaluasi || "");
            setInterviewAtInput(toInterviewInput(applicant.interview_at));
            setInterviewLocation(applicant.interview_location || "");
        }
    }, [applicant, isOpen]);

    if (!isOpen || !applicant) return null;

    const isHired = Boolean(applicant.user_hired || applicant.user_id_hired);
    const rataRata = Math.round((Number(skorLogika) + Number(skorTeknis) + Number(skorAttitude) + Number(skorSop)) / 4);
    const safeResumeUrl = safeRecruitmentUrl(applicant.resume_url);
    const safePortfolioUrl = safeRecruitmentUrl(applicant.portofolio_url);

    const matchedSource = RECRUITMENT_SOURCES.find((s) => s.id === (applicant.sumber_lamaran || sumberLamaran)) || {
        id: applicant.sumber_lamaran || "Walk-in",
        label: applicant.sumber_lamaran || "Walk-in",
        short: applicant.sumber_lamaran || "Walk-in",
        color: "bg-slate-100 text-slate-700 border-slate-200"
    };

    const handleSaveEvaluation = async (overrideStatus = null) => {
        if (!canManage) return;
        try {
            setSaving(true);
            const targetStatus = isHired ? "Diterima" : (overrideStatus || status);
            const isoInterview = interviewAtInput
                ? new Date(`${interviewAtInput}:00+07:00`).toISOString()
                : null;

            const payload = {
                skor_logika: Number(skorLogika),
                skor_teknis: Number(skorTeknis),
                skor_attitude: Number(skorAttitude),
                skor_sop: Number(skorSop),
                catatan_evaluasi: catatan.trim(),
                status: targetStatus,
                sumber_lamaran: sumberLamaran,
                interview_at: isoInterview,
                interview_location: interviewLocation.trim()
            };

            const res = await api.post(`/recruitment/applicants/${applicant.id}/evaluate`, payload);
            toast.success("Penilaian & jadwal kandidat berhasil disimpan");

            if (overrideStatus && !isHired) {
                setStatus(overrideStatus);
            }
            onUpdate?.(res.data?.data || { ...applicant, ...payload });
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal menyimpan evaluasi");
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteApplicant = async () => {
        try {
            setDeleting(true);
            await api.delete(`/recruitment/applicants/${applicant.id}`);
            toast.success("Data pelamar berhasil dihapus");
            setShowDeleteConfirm(false);
            onUpdate?.(null);
            onClose();
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal menghapus pelamar");
        } finally {
            setDeleting(false);
        }
    };

    const handleDirectWhatsApp = () => {
        let phone = String(applicant.nomor_telepon || "").replace(/\D/g, "");
        if (phone.startsWith("0")) phone = "62" + phone.slice(1);
        const posisi = applicant.job_posting?.judul_posisi || "Teknisi";
        const schedulePart = interviewAtInput
            ? ` Kami mengundang Anda untuk sesi Wawancara / Trial pada ${formatInterview(new Date(`${interviewAtInput}:00+07:00`).toISOString())}${interviewLocation.trim() ? ` di ${interviewLocation.trim()}` : ""}. Mohon konfirmasi kehadirannya ya.`
            : " terkait kelanjutan proses seleksi Anda.";
        const msg = encodeURIComponent(`Halo Kak ${applicant.nama_lengkap}, kami dari Tim Rekrutmen YVS Computer terkait lamaran posisi ${posisi}.${schedulePart}`);
        window.open(`https://wa.me/${phone}?text=${msg}`, "_blank");
    };

    return (
        <div className="modal-shell">
            <div
                className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs modal-backdrop"
                onClick={onClose}
            />

            <div className="modal-panel modal-surface modal-sheet-enter max-w-2xl z-10 flex flex-col max-h-[92dvh] overflow-hidden">
                <div className="modal-grabber shrink-0" />

                {/* Pinned Header */}
                <div className="modal-header shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 bg-slate-50/80">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
                                    {applicant.job_posting?.judul_posisi || "Posisi Umum"}
                                </span>
                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap ${STATUS_COLORS[status] || STATUS_COLORS["Baru Masuk"]}`}>
                                    {status}
                                </span>
                                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${matchedSource.color}`}>
                                    <Compass className="w-3 h-3 text-slate-400 shrink-0" />
                                    <span>{matchedSource.short}</span>
                                </span>
                                {isHired && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 whitespace-nowrap">
                                        <UserCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                                        <span>Staf Resmi (@{applicant.user_hired?.username || "aktif"})</span>
                                    </span>
                                )}
                            </div>
                            <h2 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug break-words">
                                {applicant.nama_lengkap}
                            </h2>
                            <div className="flex flex-wrap items-center gap-y-1.5 gap-x-4 text-xs text-slate-500 mt-1.5">
                                <button
                                    type="button"
                                    onClick={handleDirectWhatsApp}
                                    className="inline-flex items-center gap-1.5 text-emerald-600 hover:text-emerald-700 font-semibold cursor-pointer"
                                >
                                    <Phone className="w-3.5 h-3.5" />
                                    <span>{applicant.nomor_telepon} (WhatsApp)</span>
                                </button>
                                {applicant.email && (
                                    <span className="inline-flex items-center gap-1.5 truncate max-w-xs">
                                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                        <span className="truncate">{applicant.email}</span>
                                    </span>
                                )}
                                <span className="inline-flex items-center gap-1.5">
                                    <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{applicant.pendidikan || "-"}</span>
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{applicant.pengalaman_thn || 0} Thn Pengalaman</span>
                                </span>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-xl transition-colors shrink-0 cursor-pointer"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Safe External Document Links */}
                    {(safeResumeUrl || safePortfolioUrl) && (
                        <div className="mt-3 pt-2.5 border-t border-slate-200/70 flex flex-wrap items-center gap-2 text-xs">
                            {safeResumeUrl && (
                                <a
                                    href={safeResumeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 hover:text-blue-700 border border-blue-200 font-semibold hover:underline transition-colors"
                                    title={safeResumeUrl}
                                >
                                    <span>Buka CV / Drive ({formatExternalHost(safeResumeUrl)})</span>
                                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                </a>
                            )}
                            {safePortfolioUrl && (
                                <a
                                    href={safePortfolioUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 hover:text-blue-700 border border-blue-200 font-semibold hover:underline transition-colors"
                                    title={safePortfolioUrl}
                                >
                                    <span>Buka Portofolio ({formatExternalHost(safePortfolioUrl)})</span>
                                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                </a>
                            )}
                        </div>
                    )}
                </div>

                {/* Scrollable Body Content */}
                <div className="modal-body overflow-y-auto flex-1 custom-scrollbar px-4 sm:px-6 py-4 space-y-4">
                    {/* Jadwal Wawancara / Trial Day */}
                    <div className="bg-sky-50/60 p-4 rounded-2xl border border-sky-200/80 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <Calendar className="w-4 h-4 text-sky-600" />
                                <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                                    Jadwal Wawancara / Trial Day (WIB)
                                </span>
                            </div>
                            {interviewAtInput && (
                                <button
                                    type="button"
                                    onClick={handleDirectWhatsApp}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-2xs font-semibold cursor-pointer"
                                >
                                    <Phone className="w-3 h-3" />
                                    <span>Kirim Undangan WA</span>
                                </button>
                            )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-2xs font-semibold text-slate-600 mb-1">Tanggal &amp; Jam (WIB)</label>
                                <input
                                    type="datetime-local"
                                    disabled={!canManage}
                                    value={interviewAtInput}
                                    onChange={(e) => setInterviewAtInput(e.target.value)}
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100"
                                />
                            </div>
                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <label className="block text-2xs font-semibold text-slate-600">Lokasi / Link Meeting</label>
                                    {safeRecruitmentUrl(interviewLocation) && (
                                        <a
                                            href={safeRecruitmentUrl(interviewLocation)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-2xs font-semibold text-blue-600 hover:text-blue-700 hover:underline"
                                        >
                                            <span>Buka Link</span>
                                            <ExternalLink className="w-3 h-3" />
                                        </a>
                                    )}
                                </div>
                                <div className="relative">
                                    <MapPin className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        disabled={!canManage}
                                        maxLength={191}
                                        placeholder="Workshop Pekayon / Google Meet"
                                        value={interviewLocation}
                                        onChange={(e) => setInterviewLocation(e.target.value)}
                                        className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Rubrik Penilaian Standar KEOS */}
                    <div className="bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200/80 space-y-3.5">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <Award className="w-4 h-4 text-blue-600" />
                                <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                                    Rubrik Evaluasi KEOS (Skor 0 – 100)
                                </span>
                            </div>
                            <div className="flex items-center gap-1.5 px-3 py-1 bg-white rounded-xl border border-slate-200 shadow-2xs">
                                <span className="text-xs text-slate-500 font-medium">Rata-rata:</span>
                                <span className={`text-xs font-bold tabular-nums ${rataRata >= 75 ? "text-emerald-600" : rataRata >= 60 ? "text-amber-600" : "text-rose-600"}`}>
                                    {rataRata}/100
                                </span>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {[
                                { label: "1. Logika Troubleshooting", val: skorLogika, set: setSkorLogika, hint: "Pola pikir diagnosa akar masalah, bukan tebak-tebak." },
                                { label: "2. Keahlian Teknis (Hard Skill)", val: skorTeknis, set: setSkorTeknis, hint: "Penguasaan OS, skematik, solder, rakitan & kebersihan." },
                                { label: "3. Attitude & Integritas", val: skorAttitude, set: setSkorAttitude, hint: "Kejujuran sparepart, tata krama, dan rasa hormat ke tim." },
                                { label: "4. Kepatuhan Sistem & SOP", val: skorSop, set: setSkorSop, hint: "Kedisiplinan mengisi tiket, Defect Map & 8 Titik QC." }
                            ].map((item) => (
                                <div key={item.label} className="bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs space-y-1.5">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="font-semibold text-slate-700">{item.label}</span>
                                        <span className="font-bold text-blue-600 font-mono text-sm tabular-nums">{item.val}</span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0"
                                        max="100"
                                        disabled={!canManage}
                                        value={item.val}
                                        onChange={(e) => item.set(e.target.value)}
                                        className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer disabled:cursor-not-allowed"
                                    />
                                    <p className="text-3xs text-slate-400">{item.hint}</p>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Status & Catatan Wawancara */}
                    <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="text-xs font-semibold text-slate-700">
                                Catatan Hasil Wawancara / Observasi Trial Day
                            </label>
                            <div className="flex flex-wrap items-center gap-3">
                                <div className="flex items-center gap-1.5">
                                    <span className="text-xs text-slate-500 font-medium">Sumber:</span>
                                    <select
                                        disabled={!canManage}
                                        value={sumberLamaran}
                                        onChange={(e) => setSumberLamaran(e.target.value)}
                                        className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                                    >
                                        {RECRUITMENT_SOURCES.map((src) => (
                                            <option key={src.id} value={src.id}>{src.short}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <span className="text-xs text-slate-500 font-medium">Status:</span>
                                    <select
                                        disabled={!canManage || isHired}
                                        value={status}
                                        onChange={(e) => setStatus(e.target.value)}
                                        className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                                    >
                                        {STATUS_OPTIONS.map((opt) => (
                                            <option key={opt} value={opt}>{opt}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>

                        <textarea
                            rows={3}
                            disabled={!canManage}
                            placeholder="Tuliskan catatan hasil tes atau performa trial (misal: analisis skematik cepat, penataan baut rapi, komunikasi ramah)..."
                            value={catatan}
                            onChange={(e) => setCatatan(e.target.value)}
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
                        />
                    </div>

                    {/* Quick Pipeline Status Actions */}
                    {canManage && !isHired && (
                        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="text-xs text-slate-500 font-semibold">Alur Cepat Tahapan:</div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => handleSaveEvaluation("Tes Logika & Teknis")}
                                    className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-semibold cursor-pointer"
                                >
                                    Tes Teknis
                                </button>
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => handleSaveEvaluation("Wawancara / Trial")}
                                    className="px-2.5 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-lg text-xs font-semibold cursor-pointer"
                                >
                                    Wawancara / Trial
                                </button>
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => handleSaveEvaluation("Diterima")}
                                    className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-semibold cursor-pointer"
                                >
                                    Nyatakan Diterima
                                </button>
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => handleSaveEvaluation("Ditolak")}
                                    className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-lg text-xs font-semibold cursor-pointer"
                                >
                                    Tolak
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Provisioning Guidance Banner */}
                    {!isHired && status === "Diterima" && !canHire && (
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>Kandidat sudah berstatus <strong>Diterima</strong>. Aktivasi akun staf &amp; penetapan peran RBAC dilakukan oleh <strong>Super Admin</strong>.</span>
                        </div>
                    )}
                </div>

                {/* Pinned Footer Actions */}
                <div className="modal-footer shrink-0 px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        {canManage && (
                            <button
                                type="button"
                                onClick={() => handleSaveEvaluation()}
                                disabled={saving}
                                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Save className="w-3.5 h-3.5" />
                                <span>{saving ? "Menyimpan..." : "Simpan Evaluasi"}</span>
                            </button>
                        )}
                        {canManage && !isHired && (
                            <button
                                type="button"
                                onClick={() => setShowDeleteConfirm(true)}
                                disabled={deleting}
                                className="px-3 py-2 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Hapus</span>
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        {canHire && !isHired && status === "Diterima" && (
                            <button
                                type="button"
                                onClick={() => onOpenHireModal(applicant)}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                            >
                                <CheckCircle2 className="w-4 h-4" />
                                <span>Buat Akun Staf</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                        >
                            Tutup
                        </button>
                    </div>
                </div>
            </div>

            <ConfirmModal
                isOpen={showDeleteConfirm}
                title="Hapus Data Pelamar"
                message={`Hapus data kandidat "${applicant.nama_lengkap}" dari pipeline rekrutmen? Tindakan ini tidak dapat dibatalkan.`}
                confirmText={deleting ? "Menghapus..." : "Hapus Pelamar"}
                cancelText="Batal"
                isDanger={true}
                onConfirm={handleDeleteApplicant}
                onCancel={() => setShowDeleteConfirm(false)}
            />
        </div>
    );
}
