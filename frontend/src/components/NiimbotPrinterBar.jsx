import { useEffect, useState } from "react";
import {
    Bluetooth,
    Usb,
    Printer,
    Battery,
    AlertTriangle,
    RefreshCw,
    Unplug,
    CheckCircle2,
    Tag,
} from "lucide-react";
import toast from "react-hot-toast";
import NiimbotPrinterService from "../services/niimbotPrinterService";
import NiimbotDevicePickerModal from "./NiimbotDevicePickerModal";

/**
 * Shared reactive hook for NIIMBOT B1 Pro printer state + silent auto-reconnect.
 */
export function useNiimbotPrinter({ autoReconnect = true } = {}) {
    const [state, setState] = useState(() => NiimbotPrinterService.getState());

    useEffect(() => {
        const unsub = NiimbotPrinterService.subscribe(setState);
        if (autoReconnect) {
            NiimbotPrinterService.tryAutoReconnect();
        }
        return unsub;
    }, [autoReconnect]);

    return state;
}

/**
 * Responsive 2-row NIIMBOT B1 Pro smart printer control card.
 * Uses our custom YVS NiimbotDevicePickerModal instead of native OS popups,
 * displays live RFID paper info (type, size, remaining labels), battery %, and density (1-5).
 */
export default function NiimbotPrinterBar({ state, onConnected, showTestPrint = false }) {
    const [pickerOpen, setPickerOpen] = useState(false);
    const [refreshingPaper, setRefreshingPaper] = useState(false);
    const caps = state?.capabilities || {};

    const handleDisconnect = async () => {
        await NiimbotPrinterService.disconnect();
        toast("Printer NIIMBOT diputuskan", {
            icon: <Unplug className="w-4 h-4 text-slate-500 shrink-0" />,
        });
    };

    const handleRefreshPaper = async () => {
        setRefreshingPaper(true);
        try {
            const info = await NiimbotPrinterService.refreshPaperInfo();
            if (info?.tagPresent) {
                toast.success(
                    `Kertas terdeteksi: ${info.sizeLabel || info.typeLabel}${
                        info.remaining !== null ? ` (sisa ~${info.remaining} label)` : ""
                    }`
                );
            } else {
                toast("Chip RFID kertas tidak terbaca — pakai ukuran manual 50×30 mm", {
                    icon: <Tag className="w-4 h-4 text-blue-600 shrink-0" />,
                });
            }
        } finally {
            setRefreshingPaper(false);
        }
    };

    const handleTestPrint = async () => {
        const tid = toast.loading("Mengirim label tes ke NIIMBOT B1 Pro...");
        try {
            await NiimbotPrinterService.printTestLabel();
            toast.success("Tes cetak NIIMBOT B1 Pro berhasil!", { id: tid });
        } catch (err) {
            toast.error(err?.message || "Tes cetak gagal", { id: tid });
        }
    };

    if (!caps.supported) {
        return (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-2xs text-amber-800">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                    Cetak langsung NIIMBOT B1 Pro butuh Chrome/Edge atau APK YVS Android. Mode cetak OS/PDF tetap aktif.
                </span>
            </div>
        );
    }

    if (state.connected) {
        const modelLabel = String(state.model || "B1_PRO").replace(/_/g, " ");
        const hasWarning = state.coverOpen || state.paperLoaded === false;
        const paper = state.paperInfo;

        return (
            <div
                className={`p-3.5 rounded-2xl border space-y-3 ${
                    hasWarning
                        ? "bg-amber-50/90 border-amber-300"
                        : "bg-emerald-50/75 border-emerald-200"
                }`}
            >
                {/* Row 1: Identity + Disconnect */}
                <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                                hasWarning
                                    ? "bg-amber-100 text-amber-700"
                                    : "bg-emerald-100 text-emerald-700"
                            }`}
                        >
                            {hasWarning ? (
                                <AlertTriangle className="w-5 h-5" />
                            ) : (
                                <CheckCircle2 className="w-5 h-5" />
                            )}
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 break-words leading-snug">
                                {state.deviceName || `NIIMBOT ${modelLabel}`}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                <span className="px-1.5 py-0.5 rounded-md bg-white border border-emerald-200 text-emerald-700 text-4xs font-bold uppercase tracking-wide">
                                    {state.dpi} DPI
                                </span>
                                <span className="px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600 text-4xs font-bold uppercase">
                                    {state.transport === "serial" ? "USB-C" : "BLE"}
                                </span>
                                {typeof state.battery === "number" && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 text-4xs font-bold">
                                        <Battery className="w-3 h-3 text-emerald-600" />
                                        {state.battery}%
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={handleDisconnect}
                        disabled={state.printing}
                        className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-2xs font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    >
                        Putuskan
                    </button>
                </div>

                {/* Row 2: RFID Paper Detection Status */}
                <div className="px-2.5 py-2 rounded-xl bg-white/85 border border-slate-200/80 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1 text-2xs text-slate-700">
                        <Tag className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span className="truncate">
                            {hasWarning ? (
                                <strong className="text-amber-800">
                                    {state.coverOpen
                                        ? "Tutup kertas terbuka"
                                        : "Kertas label belum terdeteksi"}
                                </strong>
                            ) : paper?.tagPresent ? (
                                <>
                                    <strong>{paper.sizeLabel || paper.typeLabel}</strong>
                                    {paper.sizeLabel ? ` · ${paper.typeLabel}` : ""}
                                    {paper.remaining !== null ? ` · Sisa ${paper.remaining}` : ""}
                                </>
                            ) : (
                                "Kertas: 50×30 mm (Default B1 Pro · RFID non-tag)"
                            )}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={handleRefreshPaper}
                        disabled={refreshingPaper || state.printing}
                        className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer shrink-0"
                        title="Baca ulang chip RFID kertas label"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${refreshingPaper ? "animate-spin" : ""}`} />
                    </button>
                </div>

                {/* Row 3: Full-Width Touch-Friendly Density Selector + Optional Test Print */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 flex-1">
                        <span className="text-2xs font-bold text-slate-500 uppercase shrink-0">
                            Pekat
                        </span>
                        <div className="grid grid-cols-5 gap-1 flex-1">
                            {[1, 2, 3, 4, 5].map((lvl) => (
                                <button
                                    key={lvl}
                                    type="button"
                                    onClick={() => NiimbotPrinterService.setDensity(lvl)}
                                    className={`h-7 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                                        state.density === lvl
                                            ? "bg-blue-600 text-white shadow-2xs"
                                            : "text-slate-600 hover:bg-slate-100"
                                    }`}
                                    title={`Kepekatan thermal ${lvl}/5`}
                                >
                                    {lvl}
                                </button>
                            ))}
                        </div>
                    </div>

                    {showTestPrint && (
                        <button
                            type="button"
                            disabled={state.printing}
                            onClick={handleTestPrint}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer shrink-0"
                        >
                            <Printer className="w-3.5 h-3.5" />
                            <span>
                                {state.printing
                                    ? `Mencetak ${state.printProgress}%...`
                                    : `Tes Cetak ${paper?.sizeLabel || "50×30mm"}`}
                            </span>
                        </button>
                    )}
                </div>
            </div>
        );
    }

    return (
        <>
            <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200/80 space-y-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                        <Printer className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                            NIIMBOT B1 Pro Smart Label (300 DPI)
                        </p>
                        <p className="text-2xs text-slate-600 mt-0.5 leading-relaxed">
                            {state.deviceName
                                ? `Terakhir: ${state.deviceName} · Cetak langsung tanpa driver`
                                : "Hubungkan via Bluetooth BLE (HP/PWA/APK) atau USB-C tanpa driver"}
                        </p>
                    </div>
                </div>

                <div className="flex flex-col xs:flex-row items-stretch xs:items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setPickerOpen(true)}
                        disabled={state.connecting}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                    >
                        {state.connecting ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                            <Bluetooth className="w-3.5 h-3.5" />
                        )}
                        <span>{state.connecting ? "Menghubungkan..." : "Pilih & Hubungkan Printer"}</span>
                    </button>

                    {caps.canUseUsbSerial && (
                        <button
                            type="button"
                            onClick={async () => {
                                const tid = toast.loading("Menghubungkan USB-C NIIMBOT B1 Pro...");
                                try {
                                    const next = await NiimbotPrinterService.connect("serial");
                                    toast.success(`Terhubung ke ${next.deviceName} (${next.dpi} DPI)`, { id: tid });
                                    onConnected?.(next);
                                } catch (err) {
                                    if (err?.cancelled) toast.dismiss(tid);
                                    else toast.error(err?.message || "Gagal menghubungkan USB-C", { id: tid });
                                }
                            }}
                            disabled={state.connecting}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                        >
                            <Usb className="w-3.5 h-3.5 text-blue-600" />
                            <span>USB-C</span>
                        </button>
                    )}
                </div>
            </div>

            <NiimbotDevicePickerModal
                isOpen={pickerOpen}
                onClose={() => setPickerOpen(false)}
                state={state}
                onConnected={onConnected}
            />
        </>
    );
}
