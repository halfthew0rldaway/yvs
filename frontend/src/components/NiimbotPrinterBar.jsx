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
} from "lucide-react";
import toast from "react-hot-toast";
import NiimbotPrinterService from "../services/niimbotPrinterService";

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
 * Compact NIIMBOT B1 Pro smart printer control strip for QR label modals.
 * Auto-detects BLE (Android APK / Chrome PWA) and USB-C Serial (Desktop Chrome/Edge).
 */
export default function NiimbotPrinterBar({ state, onConnected }) {
    const caps = state?.capabilities || {};

    const handleConnect = async (mode, options = {}) => {
        const label = mode === "serial" ? "USB-C NIIMBOT B1 Pro" : "Bluetooth NIIMBOT B1 Pro";
        const toastId = toast.loading(`Menghubungkan ${label}...`);
        try {
            const next = await NiimbotPrinterService.connect(mode, options);
            toast.success(
                `Terhubung ke ${next.deviceName || "NIIMBOT B1 Pro"} (${next.dpi} DPI)`,
                { id: toastId }
            );
            onConnected?.(next);
        } catch (err) {
            if (err?.cancelled) {
                toast.dismiss(toastId);
            } else {
                toast.error(err?.message || "Gagal menghubungkan NIIMBOT B1 Pro", { id: toastId });
            }
        }
    };

    const handleDisconnect = async () => {
        await NiimbotPrinterService.disconnect();
        toast("Printer NIIMBOT diputuskan", {
            icon: <Unplug className="w-4 h-4 text-slate-500 shrink-0" />,
        });
    };

    if (!caps.supported) {
        return (
            <div className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-2xs text-amber-800">
                <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span className="truncate">
                        Cetak langsung NIIMBOT B1 Pro butuh Chrome/Edge atau APK YVS Android. Mode cetak OS/PDF tetap aktif.
                    </span>
                </div>
            </div>
        );
    }

    if (state.connected) {
        const modelLabel = String(state.model || "B1_PRO").replace(/_/g, " ");
        const hasWarning = state.coverOpen || state.paperLoaded === false;

        return (
            <div
                className={`px-3.5 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 ${
                    hasWarning
                        ? "bg-amber-50/90 border-amber-300"
                        : "bg-emerald-50/80 border-emerald-200"
                }`}
            >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            hasWarning
                                ? "bg-amber-100 text-amber-700"
                                : "bg-emerald-100 text-emerald-700"
                        }`}
                    >
                        {hasWarning ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-slate-900 truncate">
                                {state.deviceName || `NIIMBOT ${modelLabel}`}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/90 border border-emerald-200 text-emerald-700 text-4xs font-bold uppercase tracking-wide">
                                {state.dpi} DPI
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/90 border border-slate-200 text-slate-600 text-4xs font-bold uppercase">
                                {state.transport === "serial" ? "USB-C" : "BLE"}
                            </span>
                            {typeof state.battery === "number" && (
                                <span className="inline-flex items-center gap-0.5 text-2xs font-semibold text-slate-600">
                                    <Battery className="w-3 h-3 text-emerald-600" />
                                    {state.battery}%
                                </span>
                            )}
                        </div>
                        <p className="text-2xs text-slate-600 truncate">
                            {state.coverOpen
                                ? "Tutup kertas terbuka — tutup kompartemen sebelum mencetak"
                                : state.paperLoaded === false
                                    ? "Kertas label belum terdeteksi"
                                    : "Siap cetak langsung (default aktif, tanpa driver)"}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    {/* Density 1-5 */}
                    <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1">
                        <span className="text-4xs font-bold text-slate-500 uppercase">Pekat</span>
                        {[1, 2, 3, 4, 5].map((lvl) => (
                            <button
                                key={lvl}
                                type="button"
                                onClick={() => NiimbotPrinterService.setDensity(lvl)}
                                className={`w-5 h-5 rounded text-3xs font-bold transition-colors cursor-pointer ${
                                    state.density === lvl
                                        ? "bg-blue-600 text-white"
                                        : "text-slate-600 hover:bg-slate-100"
                                }`}
                                title={`Tingkat kepekatan thermal ${lvl}/5`}
                            >
                                {lvl}
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={handleDisconnect}
                        disabled={state.printing}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-2xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        title="Putuskan printer NIIMBOT"
                    >
                        Putuskan
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="px-3.5 py-2.5 rounded-xl bg-blue-50/70 border border-blue-200/80 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                    <Printer className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                        NIIMBOT B1 Pro Smart Label (300 DPI)
                    </p>
                    <p className="text-2xs text-slate-600 truncate">
                        {state.deviceName
                            ? `Terakhir: ${state.deviceName} · Pastikan tidak sedang terhubung di app NIIMBOT`
                            : "Putuskan dari app NIIMBOT dulu (BLE 1 koneksi), lalu hubungkan BLE / USB-C"}
                    </p>
                </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
                {caps.canUseBluetooth && (
                    <>
                        <button
                            type="button"
                            onClick={() => handleConnect("auto")}
                            disabled={state.connecting}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                        >
                            {state.connecting ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                                <Bluetooth className="w-3.5 h-3.5" />
                            )}
                            <span>{state.connecting ? "Menghubungkan..." : "Hubungkan BLE"}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => handleConnect("auto", { showAllDevices: true })}
                            disabled={state.connecting}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                            title="Tampilkan semua perangkat Bluetooth jika printer belum muncul di filter B1"
                        >
                            <span>Semua BT</span>
                        </button>
                    </>
                )}
                {caps.canUseUsbSerial && (
                    <button
                        type="button"
                        onClick={() => handleConnect("serial")}
                        disabled={state.connecting}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                        title="Hubungkan NIIMBOT B1 Pro via kabel USB-C tanpa driver (Chrome/Edge Desktop)"
                    >
                        <Usb className="w-3.5 h-3.5 text-blue-600" />
                        <span>USB-C</span>
                    </button>
                )}
            </div>
        </div>
    );
}
