import { useState, useEffect, useCallback } from "react";
import { X, UserCheck, ShieldCheck, Mail, Lock, User, CheckCircle2, RefreshCw, Copy, Check } from "lucide-react";
import api from "../../services/api";
import toast from "react-hot-toast";

function generateStrongPassword(length = 16) {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*";
    const bytes = new Uint8Array(length);
    if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
        window.crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let result = "";
    for (let i = 0; i < length; i++) {
        result += alphabet[bytes[i] % alphabet.length];
    }
    return result;
}

export default function HireApplicantModal({ isOpen, onClose, applicant, onSuccess }) {
    const [roles, setRoles] = useState([]);
    const [loadingRoles, setLoadingRoles] = useState(false);
    const [roleId, setRoleId] = useState("");
    const [username, setUsername] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [copiedCreds, setCopiedCreds] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const pickDefaultRole = useCallback((roleList, departemen) => {
        if (!roleList.length) return "";
        const dept = String(departemen || "").toLowerCase();
        const preferSlug = dept.includes("frontliner") || dept.includes("back office") || dept.includes("admin")
            ? "admin"
            : "teknisi";
        const matched = roleList.find((r) => String(r.slug || "").toLowerCase() === preferSlug) || roleList[0];
        return matched ? String(matched.id) : "";
    }, []);

    useEffect(() => {
        if (!isOpen || !applicant) return;
        const baseUsername = (
            applicant.nama_lengkap
                ? applicant.nama_lengkap.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 20)
                : (applicant.email ? applicant.email.split("@")[0].toLowerCase().replace(/[^a-z0-9._-]/g, "") : "staf")
        ) || `staf${applicant.id}`;
        const finalUsername = baseUsername.length >= 3 ? baseUsername : `${baseUsername}${applicant.id}`;

        setUsername(finalUsername);
        setEmail(applicant.email || `${finalUsername}@komputerawet.com`);
        setPassword(generateStrongPassword(16));
        setCopiedCreds(false);

        let cancelled = false;
        setLoadingRoles(true);
        api.get("/roles")
            .then((res) => {
                if (cancelled) return;
                const list = Array.isArray(res.data) ? res.data : (res.data?.data || []);
                setRoles(list);
                setRoleId(pickDefaultRole(list, applicant.job_posting?.departemen));
            })
            .catch(() => {
                if (!cancelled) {
                    setRoles([]);
                    toast.error("Gagal memuat daftar peran RBAC. Pastikan Anda login sebagai Super Admin.");
                }
            })
            .finally(() => {
                if (!cancelled) setLoadingRoles(false);
            });

        return () => {
            cancelled = true;
        };
    }, [applicant, isOpen, pickDefaultRole]);

    useEffect(() => {
        if (!isOpen) return;
        function handleKeyDown(e) {
            if (e.key === "Escape" && !submitting) onClose();
        }
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, submitting, onClose]);

    if (!isOpen || !applicant) return null;

    const handleCopyCredentials = async () => {
        const text = `Akun Staf YVS Computer\nUsername: ${username.trim().toLowerCase()}\nEmail: ${email.trim().toLowerCase()}\nKata Sandi Awal: ${password}`;
        try {
            await navigator.clipboard.writeText(text);
            setCopiedCreds(true);
            toast.success("Kredensial awal disalin ke clipboard");
            window.setTimeout(() => setCopiedCreds(false), 2000);
        } catch {
            toast.error("Gagal menyalin otomatis. Salin manual dari kolom di atas.");
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const cleanUsername = username.trim().toLowerCase();
        const cleanEmail = email.trim().toLowerCase();
        if (!/^[a-z0-9._-]{3,50}$/.test(cleanUsername)) {
            toast.error("Username minimal 3 karakter (huruf kecil, angka, titik, garis bawah, atau strip).");
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            toast.error("Alamat email staf wajib valid.");
            return;
        }
        if (!roleId) {
            toast.error("Pilih peran (role) RBAC untuk staf baru.");
            return;
        }
        if (password.trim().length < 12) {
            toast.error("Kata sandi awal minimal 12 karakter unik.");
            return;
        }

        try {
            setSubmitting(true);
            const payload = {
                username: cleanUsername,
                email: cleanEmail,
                password: password,
                role_id: Number(roleId)
            };

            const res = await api.post(`/recruitment/applicants/${applicant.id}/hire`, payload);
            toast.success(res.data?.message || "Akun staf dan hak aksesnya berhasil dibuat!");
            onSuccess();
            onClose();
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal meng-onboard staf");
        } finally {
            setSubmitting(false);
        }
    };

    const selectedRoleObj = roles.find((r) => String(r.id) === String(roleId));

    return (
        <div className="modal-shell">
            <div
                className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs modal-backdrop"
                onClick={() => !submitting && onClose()}
            />

            <div className="modal-panel modal-surface modal-sheet-enter max-w-md z-10 flex flex-col max-h-[90dvh] overflow-hidden">
                <div className="modal-grabber shrink-0" />

                {/* Pinned Header */}
                <div className="modal-header shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 bg-emerald-50/70 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                            <UserCheck className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                                Aktivasi Akun Staf Baru
                            </h2>
                            <p className="text-xs text-slate-500 truncate">
                                Buat akun &amp; tetapkan peran RBAC resmi YVS Computer
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-xl transition-colors shrink-0 cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Scrollable Form */}
                <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                    <div className="modal-body overflow-y-auto flex-1 custom-scrollbar px-4 sm:px-6 py-4 space-y-3.5">
                        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 space-y-1">
                            <div className="text-2xs text-slate-500 font-semibold uppercase tracking-wider">Kandidat Diterima</div>
                            <div className="text-sm font-bold text-slate-900">{applicant.nama_lengkap}</div>
                            <div className="text-xs text-blue-600 font-semibold">
                                Posisi: {applicant.job_posting?.judul_posisi || "Staf"} ({applicant.job_posting?.departemen || "Umum"})
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Username Login <span className="text-rose-500">*</span>
                            </label>
                            <div className="relative">
                                <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    placeholder="dimas, teknisi2"
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ""))}
                                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                                    required
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Alamat Email Staf <span className="text-rose-500">*</span>
                            </label>
                            <div className="relative">
                                <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="email"
                                    placeholder="nama@komputerawet.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    required
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Peran &amp; Hak Akses Sistem (RBAC) <span className="text-rose-500">*</span>
                            </label>
                            <div className="relative">
                                <ShieldCheck className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                                <select
                                    value={roleId}
                                    onChange={(e) => setRoleId(e.target.value)}
                                    disabled={loadingRoles || roles.length === 0}
                                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                                    required
                                >
                                    {loadingRoles ? (
                                        <option value="">Memuat daftar peran...</option>
                                    ) : roles.length === 0 ? (
                                        <option value="">Tidak ada peran tersedia</option>
                                    ) : (
                                        roles.map((r) => (
                                            <option key={r.id} value={String(r.id)}>
                                                {r.name} ({r.permissions?.length || 0} hak akses)
                                            </option>
                                        ))
                                    )}
                                </select>
                            </div>
                            {selectedRoleObj?.description && (
                                <p className="text-2xs text-slate-500 mt-1 leading-relaxed">
                                    {selectedRoleObj.description}
                                </p>
                            )}
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <label className="block text-xs font-semibold text-slate-700">
                                    Kata Sandi Awal Unik <span className="text-rose-500">*</span>
                                </label>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setPassword(generateStrongPassword(16))}
                                        className="inline-flex items-center gap-1 text-2xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                                    >
                                        <RefreshCw className="w-3 h-3" /> Acak
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleCopyCredentials}
                                        className="inline-flex items-center gap-1 text-2xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                                    >
                                        {copiedCreds ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                        {copiedCreds ? "Disalin" : "Salin"}
                                    </button>
                                </div>
                            </div>
                            <div className="relative">
                                <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    minLength={12}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    required
                                />
                            </div>
                            <p className="text-2xs text-slate-500 mt-1">
                                Minimal 12 karakter unik. Salin dan berikan ke staf; staf dapat mengubah sandi dari menu Profil.
                            </p>
                        </div>
                    </div>

                    {/* Pinned Footer */}
                    <div className="modal-footer shrink-0 px-4 sm:px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={submitting}
                            className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            disabled={submitting || loadingRoles || !roleId}
                            className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>{submitting ? "Mengaktifkan..." : "Buat Akun Staf"}</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
