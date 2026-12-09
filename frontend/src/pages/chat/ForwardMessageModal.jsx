import { useEffect, useRef, useState } from "react";
import { X, Search, Forward, Check, Users, Loader2 } from "lucide-react";
import api from "../../services/api";
import { formatMessageSnippet } from "./chatMessageUtils";

const MAX_FORWARD_TARGETS = 5;

export default function ForwardMessageModal({ isOpen, message, onClose, onForward }) {
    const [searchQuery, setSearchQuery] = useState("");
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(false);
    const [selectedIds, setSelectedIds] = useState([]);
    const [submitting, setSubmitting] = useState(false);
    const inputRef = useRef(null);

    useEffect(() => {
        if (!isOpen) return;
        setSearchQuery("");
        setSelectedIds([]);
        setTimeout(() => inputRef.current?.focus(), 80);
    }, [isOpen, message?.id]);

    useEffect(() => {
        if (!isOpen) return;
        let mounted = true;
        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                const res = await api.get("/chat/users", {
                    params: { q: searchQuery.trim() },
                    skipCache: true
                });
                if (mounted) setUsers(Array.isArray(res.data) ? res.data : []);
            } catch {
                if (mounted) setUsers([]);
            } finally {
                if (mounted) setLoading(false);
            }
        }, 150);

        return () => {
            mounted = false;
            clearTimeout(timer);
        };
    }, [isOpen, searchQuery]);

    useEffect(() => {
        if (!isOpen) return;
        const handleEsc = (e) => {
            if (e.key === "Escape" && !submitting) onClose();
        };
        window.addEventListener("keydown", handleEsc);
        return () => window.removeEventListener("keydown", handleEsc);
    }, [isOpen, submitting, onClose]);

    if (!isOpen || !message) return null;

    const toggleUser = (userId) => {
        setSelectedIds((prev) => {
            if (prev.includes(userId)) {
                return prev.filter((id) => id !== userId);
            }
            if (prev.length >= MAX_FORWARD_TARGETS) return prev;
            return [...prev, userId];
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (selectedIds.length === 0 || submitting) return;
        setSubmitting(true);
        try {
            await onForward(message, selectedIds);
            onClose();
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="modal-shell z-[100]" role="dialog" aria-modal="true" aria-labelledby="forward-modal-title">
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs modal-backdrop" onClick={() => !submitting && onClose()} />
            <div className="modal-panel max-w-md z-10 flex flex-col max-h-[85dvh] overflow-hidden">
                <div className="modal-grabber" />

                {/* Pinned Header */}
                <div className="modal-header shrink-0 flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div className="min-w-0">
                        <h3 id="forward-modal-title" className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                            <Forward className="w-4 h-4 text-blue-600 shrink-0" />
                            <span>Teruskan Pesan</span>
                        </h3>
                        <p className="text-2xs text-slate-500 mt-0.5">
                            Pilih hingga {MAX_FORWARD_TARGETS} rekan staf tujuan
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-40"
                        aria-label="Tutup"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                    {/* Message Preview & Search */}
                    <div className="px-4 pt-3 pb-2.5 bg-slate-50/80 border-b border-slate-200 space-y-2.5 shrink-0">
                        <div className="rounded-xl bg-white border border-slate-200 px-3 py-2 shadow-2xs">
                            <p className="text-2xs font-semibold text-slate-400 uppercase tracking-wide">
                                Pratinjau Pesan
                            </p>
                            <p className="text-xs text-slate-700 mt-0.5 line-clamp-2 break-words">
                                {formatMessageSnippet(message.body)}
                            </p>
                        </div>

                        <div className="relative">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                ref={inputRef}
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Cari nama atau username staf..."
                                className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery("")}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                                    aria-label="Hapus pencarian"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Scrollable Staff List */}
                    <div className="modal-body overflow-y-auto flex-1 custom-scrollbar divide-y divide-slate-100 px-2 py-1">
                        {loading ? (
                            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                                <span>Memuat daftar staf...</span>
                            </div>
                        ) : users.length === 0 ? (
                            <div className="py-10 text-center text-slate-400">
                                <Users className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                                <p className="text-xs font-semibold text-slate-600">Staf tidak ditemukan</p>
                                <p className="text-2xs text-slate-400 mt-0.5">Coba kata kunci lain.</p>
                            </div>
                        ) : (
                            users.map((person) => {
                                const checked = selectedIds.includes(person.id);
                                const maxed = !checked && selectedIds.length >= MAX_FORWARD_TARGETS;
                                return (
                                    <button
                                        key={person.id}
                                        type="button"
                                        disabled={maxed}
                                        onClick={() => toggleUser(person.id)}
                                        className={`w-full text-left px-3 py-2.5 rounded-xl my-0.5 transition-colors flex items-center gap-3 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                                            checked ? "bg-blue-50/90" : "hover:bg-slate-50"
                                        }`}
                                    >
                                        <div
                                            className={`w-9 h-9 rounded-full font-extrabold text-xs flex items-center justify-center shrink-0 border transition-colors ${
                                                checked
                                                    ? "bg-blue-600 text-white border-blue-700"
                                                    : "bg-slate-100 text-slate-700 border-slate-200"
                                            }`}
                                        >
                                            {person.nama ? person.nama.charAt(0).toUpperCase() : "U"}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                                                {person.nama}
                                            </p>
                                            <p className="text-2xs text-slate-500 truncate">
                                                @{person.username || "staf"} &bull;{" "}
                                                <span className="uppercase font-semibold">{person.role || "Staf"}</span>
                                            </p>
                                        </div>
                                        <div
                                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all ${
                                                checked
                                                    ? "bg-blue-600 border-blue-600 text-white"
                                                    : "border-slate-300 bg-white"
                                            }`}
                                        >
                                            {checked && <Check className="w-3.5 h-3.5" />}
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>

                    {/* Pinned Footer */}
                    <div className="modal-footer shrink-0 border-t border-slate-200 bg-slate-50/70 px-4 py-3 flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-slate-600">
                            {selectedIds.length > 0
                                ? `${selectedIds.length} tujuan dipilih`
                                : "Belum ada tujuan dipilih"}
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={onClose}
                                disabled={submitting}
                                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer disabled:opacity-40"
                            >
                                Batal
                            </button>
                            <button
                                type="submit"
                                disabled={selectedIds.length === 0 || submitting}
                                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                            >
                                {submitting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                    <Forward className="w-3.5 h-3.5" />
                                )}
                                <span>Teruskan</span>
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
}
