import { useEffect, useRef } from "react";
import { SlidersHorizontal, X, RotateCcw } from "lucide-react";

/**
 * Reusable floating FilterPopover:
 * - Hidden by default so list/table content stays immediately visible above the fold.
 * - Desktop (>= sm): floating popover anchored to trigger (never pushes content below).
 * - Mobile (< sm): accessible bottom sheet with backdrop & grabber (zero clipping/overflow).
 * - Supports click-outside & Escape close, active filter count badge, and 1-click Reset.
 */
export default function FilterPopover({
    isOpen,
    onToggle,
    onClose,
    activeCount = 0,
    onReset,
    title = "Filter & Penyaringan",
    subtitle = "",
    panelClassName = "sm:w-[640px]",
    align = "right", // "right" | "left"
    triggerLabel = "Filter",
    children
}) {
    const containerRef = useRef(null);

    useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (e) => {
            if (e.key === "Escape") onClose?.();
        };

        const handlePointerDown = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                onClose?.();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        document.addEventListener("mousedown", handlePointerDown);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            document.removeEventListener("mousedown", handlePointerDown);
        };
    }, [isOpen, onClose]);

    return (
        <div ref={containerRef} className="relative shrink-0">
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={isOpen}
                aria-haspopup="dialog"
                className={`h-10 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                    isOpen || activeCount > 0
                        ? "bg-blue-50 text-blue-700 border-blue-300 shadow-2xs ring-2 ring-blue-500/15"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300 shadow-2xs"
                }`}
                title="Buka menu filter"
            >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>{triggerLabel}</span>
                {activeCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-2xs font-bold tabular-nums leading-none">
                        {activeCount}
                    </span>
                )}
            </button>

            {isOpen && (
                <>
                    {/* Mobile backdrop */}
                    <div
                        className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs z-[95] sm:hidden"
                        onClick={onClose}
                    />

                    {/* Floating Popover (Desktop) / Bottom Sheet (Mobile) */}
                    <div
                        role="dialog"
                        aria-label={title}
                        className={`fixed inset-x-0 bottom-0 z-[100] sm:inset-auto sm:absolute sm:top-full sm:mt-2 sm:z-40 ${
                            align === "left" ? "sm:left-0" : "sm:right-0"
                        } w-full ${panelClassName} sm:max-w-[calc(100vw-2rem)] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200/90 shadow-2xl ring-1 ring-slate-900/5 flex flex-col max-h-[82dvh] sm:max-h-[72dvh] overflow-hidden`}
                    >
                        {/* Mobile grabber */}
                        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
                            <div className="w-10 h-1 rounded-full bg-slate-300" />
                        </div>

                        {/* Pinned Header */}
                        <div className="shrink-0 px-4 py-3 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                                <h3 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                    <span className="truncate">{title}</span>
                                </h3>
                                {subtitle && (
                                    <p className="text-2xs text-slate-500 mt-0.5 truncate">{subtitle}</p>
                                )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                                {activeCount > 0 && onReset && (
                                    <button
                                        type="button"
                                        onClick={onReset}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-2xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
                                    >
                                        <RotateCcw className="w-3 h-3 shrink-0" />
                                        <span>Reset ({activeCount})</span>
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                                    aria-label="Tutup filter"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {/* Scrollable Filter Controls */}
                        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-3.5">
                            {children}
                        </div>

                        {/* Compact Pinned Footer */}
                        <div className="shrink-0 px-4 py-2.5 border-t border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-2">
                            <span className="text-2xs text-slate-500">
                                {activeCount > 0
                                    ? `${activeCount} filter sedang aktif`
                                    : "Tidak ada filter aktif"}
                            </span>
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                            >
                                Selesai
                            </button>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
