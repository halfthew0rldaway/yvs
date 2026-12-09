import { useRef } from "react";
import { 
    X, 
    Share2, 
    Copy, 
    ExternalLink, 
    Sparkles, 
    Globe, 
    Link2
} from "lucide-react";
import toast from "react-hot-toast";
import { generateBroadcastText } from "./jobPresets";
import AppConfig from "../../services/config";

const DEFAULT_PLATFORMS = [
    { name: "Glints", url: "https://employers.glints.id" },
    { name: "Jobstreet", url: "https://www.jobstreet.co.id/employers/" },
    { name: "LinkedIn", url: "https://www.linkedin.com/talent/post-a-job" },
    { name: "KitaLulus", url: "https://bisnis.kitalulus.com" },
    { name: "WhatsApp", url: "https://web.whatsapp.com" }
];

export default function ShareJobModal({ isOpen, onClose, job }) {
    const linkInput = useRef(null);
    const textInput = useRef(null);
    if (!isOpen || !job) return null;

    const active = job.status === "Aktif";
    const origin = AppConfig.isNative ? AppConfig.assetBaseUrl : window.location.origin;
    const applicationUrl = active && job.is_public
        ? new URL(`/karir/${encodeURIComponent(job.id)}`, origin).href
        : "";
    const broadcastText = generateBroadcastText(job, applicationUrl);

    async function copy(value, input, successMessage) {
        try {
            await navigator.clipboard.writeText(value);
            toast.success(successMessage);
        } catch {
            input.current?.focus();
            input.current?.select();
            toast.error("Penyalinan otomatis tidak tersedia. Salin teks yang sudah dipilih.");
        }
    }

    let savedLinks = job.external_links;
    if (typeof savedLinks === "string") {
        try {
            savedLinks = JSON.parse(savedLinks);
        } catch {
            savedLinks = [];
        }
    }
    savedLinks = Array.isArray(savedLinks)
        ? savedLinks.filter(link => typeof link?.url === "string" && /^https?:\/\//i.test(link.url.trim()))
        : [];

    return (
        <div className="modal-shell">
            {/* 60fps Hardware-Accelerated Backdrop */}
            <div 
                className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs modal-backdrop" 
                onClick={onClose} 
            />

            <div className="modal-panel modal-surface modal-sheet-enter max-w-2xl z-10">
                <div className="modal-grabber" />
                
                {/* Header */}
                <div className="px-4 sm:px-6 py-3.5 sm:py-5 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3.5">
                        <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shadow-xs shrink-0">
                            <Share2 className="w-5 h-5" />
                        </div>
                        <div>
                            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                                Bagikan lowongan
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Salin tautan lamaran atau teks lowongan untuk kanal rekrutmen.
                            </p>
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

                {/* Content */}
                <div className="modal-body space-y-4 sm:space-y-5">
                    
                    {applicationUrl ? (
                        <div className="space-y-2">
                            <label htmlFor="recruitment-public-link" className="text-sm font-semibold text-slate-800">Tautan lamaran publik</label>
                            <div className="flex flex-wrap gap-2">
                                <input id="recruitment-public-link" ref={linkInput} readOnly value={applicationUrl}
                                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 px-3 text-sm text-slate-800" />
                                <button type="button" onClick={() => copy(applicationUrl, linkInput, "Tautan lamaran disalin.")}
                                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-semibold text-blue-800 hover:bg-blue-100">
                                    <Copy size={16} aria-hidden="true" /> Salin tautan
                                </button>
                            </div>
                            <a href={applicationUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline">
                                Buka formulir lamaran <ExternalLink size={15} aria-hidden="true" />
                            </a>
                        </div>
                    ) : (
                        <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
                            {active ? "Aktifkan formulir lamaran publik di pengaturan lowongan untuk mendapatkan tautan." : "Aktifkan kembali lowongan sebelum membagikannya."}
                        </p>
                    )}
                    {/* Shortcut Buttons to Open External Platforms */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                Shortcut Platform Cari Kerja:
                            </span>
                            <span className="text-2xs text-slate-400">
                                Buka tab baru & langsung paste
                            </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            {/* Saved custom URLs on this job */}
                            {savedLinks.length > 0 ? (
                                savedLinks.map((link, idx) => (
                                    <a
                                        key={idx}
                                        href={link.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold transition-all shadow-2xs"
                                    >
                                        <Link2 className="w-3.5 h-3.5 text-blue-600" />
                                        <span>Buka {link.platform || "Listing Loker"}</span>
                                        <ExternalLink className="w-3 h-3 ml-0.5 text-blue-400" />
                                    </a>
                                ))
                            ) : null}

                            {/* Generic Platform Shortcuts */}
                            {DEFAULT_PLATFORMS.map((plat, idx) => (
                                <a
                                    key={idx}
                                    href={plat.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-all"
                                >
                                    <Globe className="w-3 h-3 text-slate-400" />
                                    <span>{plat.name}</span>
                                    <ExternalLink className="w-3 h-3 text-slate-400" />
                                </a>
                            ))}
                        </div>
                    </div>

                    {/* Preview Box with 1-Click Copy */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <div className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                                <span>Format Teks Siap Copas:</span>
                            </div>

                            {active && (
                                <button
                                    type="button"
                                    onClick={() => copy(broadcastText, textInput, "Teks lowongan disalin.")}
                                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700"
                                >
                                    <Copy size={15} aria-hidden="true" /> Salin teks
                                </button>
                            )}
                        </div>

                        <div className="relative">
                            <textarea
                                ref={textInput}
                                readOnly
                                aria-label="Teks lowongan"
                                rows={12}
                                value={broadcastText}
                                onClick={(e) => e.target.select()}
                                className="w-full p-4 bg-slate-50 text-slate-800 text-sm rounded-2xl border border-slate-200 leading-relaxed shadow-xs select-all focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                            />
                        </div>
                    </div>

                </div>

                {/* Footer */}
                <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">
                        Tips: Bagikan ke grup WhatsApp alumni SMK/kampus atau feed media sosial toko.
                    </span>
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
    );
}

