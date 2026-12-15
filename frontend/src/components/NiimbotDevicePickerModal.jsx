import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
    X,
    Bluetooth,
    Usb,
    Printer,
    Radio,
    RefreshCw,
    Signal,
    CheckCircle2,
    AlertCircle,
    ChevronRight,
} from "lucide-react";
import toast from "react-hot-toast";
import NiimbotPrinterService from "../services/niimbotPrinterService";

/**
 * Custom YVS-branded NIIMBOT printer selection modal.
 * - On Android Capacitor APK: uses live `BleClient.requestLEScan` so users get a native-free,
 *   responsive YVS bottom sheet instead of Android's flat system BLE dialog.
 * - On Web Chrome/Edge (PWA & Desktop): presents clean BLE + USB-C connection choices.
 */
export default function NiimbotDevicePickerModal({ isOpen, onClose, state, onConnected }) {
    const [scanning, setScanning] = useState(false);
    const [devices, setDevices] = useState([]);
    const [showAll, setShowAll] = useState(false);
    const [connectingId, setConnectingId] = useState(null);
    const [scanError, setScanError] = useState(null);

    const caps = state?.capabilities || {};
    const isNative = Boolean(caps.isNative);

    const startScan = async () => {
        if (!isNative) return;
        setScanning(true);
        setScanError(null);
        setDevices([]);
        try {
            await NiimbotPrinterService.startBleScan(
                (found) => {
                    setDevices((prev) => {
                        const idx = prev.findIndex((d) => d.deviceId === found.deviceId);
                        if (idx >= 0) {
                            const updated = [...prev];
                            updated[idx] = {
                                ...updated[idx],
                                ...found,
                                name: found.hasName ? found.name : updated[idx].name,
                                hasName: found.hasName || updated[idx].hasName,
                                isNiimbot: found.isNiimbot || updated[idx].isNiimbot,
                            };
                            return updated;
                        }
                        return [...prev, found];
                    });
                },
                { durationMs: 10000 }
            );
            setTimeout(() => setScanning(false), 10000);
        } catch (err) {
            setScanning(false);
            setScanError(err?.message || "Gagal memindai Bluetooth. Pastikan Bluetooth & izin lokasi aktif.");
        }
    };

    useEffect(() => {
        if (isOpen && isNative) {
            startScan();
        }
        return () => {
            if (isNative) {
                NiimbotPrinterService.stopBleScan();
            }
        };
    }, [isOpen, isNative]);

    const sortedDevices = useMemo(() => {
        const filtered = showAll ? devices : devices.filter((d) => d.isNiimbot);
        return [...filtered].sort((a, b) => {
            if (a.isNiimbot !== b.isNiimbot) return a.isNiimbot ? -1 : 1;
            const rssiA = typeof a.rssi === "number" ? a.rssi : -999;
            const rssiB = typeof b.rssi === "number" ? b.rssi : -999;
            return rssiB - rssiA;
        });
    }, [devices, showAll]);

    const niimbotCount = useMemo(() => devices.filter((d) => d.isNiimbot).length, [devices]);

    if (!isOpen) return null;

    const handleSelectNativeDevice = async (device) => {
        setConnectingId(device.deviceId);
        const toastId = toast.loading(`Menghubungkan ke ${device.name}...`);
        try {
            await NiimbotPrinterService.stopBleScan();
            setScanning(false);
            const next = await NiimbotPrinterService.connect("capacitor-ble", {
                deviceId: device.deviceId,
                deviceName: device.name,
            });
            toast.success(`Terhubung ke ${next.deviceName} (${next.dpi} DPI)`, { id: toastId });
            onConnected?.(next);
            onClose();
        } catch (err) {
            toast.error(err?.message || "Gagal menghubungkan ke printer", { id: toastId });
        } finally {
            setConnectingId(null);
        }
    };

    const handleWebConnect = async (mode, options = {}) => {
        const label = mode === "serial" ? "USB-C NIIMBOT B1 Pro" : "Bluetooth NIIMBOT B1 Pro";
        const toastId = toast.loading(`Menghubungkan ${label}...`);
        try {
            const next = await NiimbotPrinterService.connect(mode, options);
            toast.success(`Terhubung ke ${next.deviceName} (${next.dpi} DPI)`, { id: toastId });
            onConnected?.(next);
            onClose();
        } catch (err) {
            if (err?.cancelled) {
                toast.dismiss(toastId);
            } else {
                toast.error(err?.message || "Gagal menghubungkan NIIMBOT", { id: toastId });
            }
        }
    };

    const handleClose = () => {
        if (isNative) NiimbotPrinterService.stopBleScan();
        onClose();
    };

    const modal = (
        <div
            className="modal-shell z-[120] bg-slate-900/50 backdrop-blur-xs animate-fadeIn"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
                if (e.target === e.currentTarget) handleClose();
            }}
        >
            <div className="modal-panel max-w-md flex flex-col max-h-[88dvh]">
                <div className="modal-grabber" />

                {/* Header */}
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                            <Printer className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-sm font-bold text-slate-900 truncate">
                                Pilih Printer NIIMBOT B1 Pro
                            </h3>
                            <p className="text-2xs text-slate-500 truncate">
                                {isNative
                                    ? "Pemindaian Bluetooth LE langsung (300 DPI)"
                                    : "Koneksi langsung tanpa install driver"}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleClose}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                        aria-label="Tutup"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="p-4 sm:p-5 overflow-y-auto flex-1 min-h-0 custom-scrollbar space-y-3.5">
                    {/* Quick Tip Banner */}
                    <div className="px-3 py-2.5 rounded-xl bg-blue-50/70 border border-blue-100 flex items-start gap-2.5 text-2xs text-blue-800">
                        <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                        <p className="leading-relaxed">
                            Pastikan printer <strong>menyala</strong> dan <strong>tidak sedang terhubung</strong> di aplikasi NIIMBOT resmi (Bluetooth LE hanya mendukung 1 koneksi aktif).
                        </p>
                    </div>

                    {isNative ? (
                        <>
                            {/* Filter Tabs + Rescan */}
                            <div className="flex items-center justify-between gap-2">
                                <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
                                    <button
                                        type="button"
                                        onClick={() => setShowAll(false)}
                                        className={`px-2.5 py-1.5 rounded-lg text-2xs font-bold transition-all cursor-pointer ${
                                            !showAll
                                                ? "bg-white text-blue-600 shadow-2xs"
                                                : "text-slate-600 hover:text-slate-800"
                                        }`}
                                    >
                                        NIIMBOT ({niimbotCount})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setShowAll(true)}
                                        className={`px-2.5 py-1.5 rounded-lg text-2xs font-bold transition-all cursor-pointer ${
                                            showAll
                                                ? "bg-white text-blue-600 shadow-2xs"
                                                : "text-slate-600 hover:text-slate-800"
                                        }`}
                                    >
                                        Semua ({devices.length})
                                    </button>
                                </div>

                                <button
                                    type="button"
                                    onClick={startScan}
                                    disabled={scanning}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-2xs font-bold transition-colors cursor-pointer shrink-0"
                                >
                                    <RefreshCw className={`w-3.5 h-3.5 ${scanning ? "animate-spin" : ""}`} />
                                    <span>{scanning ? "Memindai..." : "Pindai Ulang"}</span>
                                </button>
                            </div>

                            {scanError && (
                                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                                    {scanError}
                                </div>
                            )}

                            {/* Live Scanned Device List */}
                            <div className="space-y-2">
                                {sortedDevices.length === 0 ? (
                                    <div className="py-8 px-4 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70">
                                        <Radio
                                            className={`w-8 h-8 mx-auto mb-2.5 ${
                                                scanning ? "text-blue-500 animate-pulse" : "text-slate-300"
                                            }`}
                                        />
                                        <p className="text-xs font-bold text-slate-700">
                                            {scanning
                                                ? "Mencari NIIMBOT B1 Pro di sekitar..."
                                                : showAll
                                                    ? "Tidak ada perangkat BLE terdeteksi"
                                                    : "Printer NIIMBOT belum terdeteksi"}
                                        </p>
                                        <p className="text-2xs text-slate-500 mt-1">
                                            {scanning
                                                ? "Dekatkan HP ke printer B1 Pro yang menyala"
                                                : "Klik Pindai Ulang atau buka tab Semua"}
                                        </p>
                                    </div>
                                ) : (
                                    sortedDevices.map((device) => {
                                        const isCurrent = state?.connected && state?.deviceId === device.deviceId;
                                        const isBusy = connectingId === device.deviceId;
                                        return (
                                            <button
                                                key={device.deviceId}
                                                type="button"
                                                disabled={Boolean(connectingId)}
                                                onClick={() => handleSelectNativeDevice(device)}
                                                className={`w-full text-left p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 ${
                                                    isCurrent
                                                        ? "border-emerald-300 bg-emerald-50/70 ring-2 ring-emerald-500/15"
                                                        : device.isNiimbot
                                                            ? "border-blue-200 bg-blue-50/30 hover:bg-blue-50/70 hover:border-blue-400"
                                                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                                                }`}
                                            >
                                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                                    <div
                                                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                                            isCurrent
                                                                ? "bg-emerald-100 text-emerald-700"
                                                                : device.isNiimbot
                                                                    ? "bg-blue-100 text-blue-600"
                                                                    : "bg-slate-100 text-slate-500"
                                                        }`}
                                                    >
                                                        {isCurrent ? (
                                                            <CheckCircle2 className="w-5 h-5" />
                                                        ) : device.isNiimbot ? (
                                                            <Printer className="w-5 h-5" />
                                                        ) : (
                                                            <Bluetooth className="w-5 h-5" />
                                                        )}
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            <span className="text-xs font-bold text-slate-900 break-all">
                                                                {device.name}
                                                            </span>
                                                            {device.isNiimbot && (
                                                                <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-4xs font-bold uppercase tracking-wide shrink-0">
                                                                    NIIMBOT
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="flex items-center gap-2 mt-0.5 text-2xs text-slate-500 font-mono">
                                                            <span className="truncate">{device.deviceId}</span>
                                                            {typeof device.rssi === "number" && (
                                                                <span className="inline-flex items-center gap-0.5 font-sans font-semibold text-slate-600 shrink-0">
                                                                    <Signal className="w-3 h-3 text-blue-500" />
                                                                    {device.rssi} dBm
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="shrink-0">
                                                    {isBusy ? (
                                                        <RefreshCw className="w-4 h-4 text-blue-600 animate-spin" />
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-2xs font-bold text-blue-600 shadow-2xs">
                                                            <span>{isCurrent ? "Aktif" : "Pilih"}</span>
                                                            <ChevronRight className="w-3.5 h-3.5" />
                                                        </span>
                                                    )}
                                                </div>
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        </>
                    ) : (
                        /* Web / Desktop Browser Connection Sheet (Fedora/Linux, Windows, macOS, Mobile Chrome) */
                        <div className="space-y-2.5">
                            {caps.canUseUsbSerial && (
                                <button
                                    type="button"
                                    disabled={state?.connecting}
                                    onClick={() => handleWebConnect("serial")}
                                    className={`w-full p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 text-left cursor-pointer ${
                                        caps.isLinuxDesktop || !caps.canUseBluetooth
                                            ? "border-blue-200 bg-blue-50/40 hover:bg-blue-50 hover:border-blue-400"
                                            : "border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300"
                                    }`}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div
                                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                                caps.isLinuxDesktop || !caps.canUseBluetooth
                                                    ? "bg-blue-600 text-white"
                                                    : "bg-slate-100 text-slate-700"
                                            }`}
                                        >
                                            <Usb className="w-5 h-5" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <p className="text-xs font-bold text-slate-900">
                                                    Kabel USB-C (Tanpa Driver)
                                                </p>
                                                {caps.isLinuxDesktop && (
                                                    <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-4xs font-bold uppercase">
                                                        Terbaik di Linux
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-2xs text-slate-600 mt-0.5">
                                                Colok langsung via USB-C di Chrome/Chromium/Edge — auto-reconnect otomatis
                                            </p>
                                        </div>
                                    </div>
                                    <ChevronRight className="w-4 h-4 text-blue-600 shrink-0" />
                                </button>
                            )}

                            {caps.canUseBluetooth && (
                                <button
                                    type="button"
                                    disabled={state?.connecting}
                                    onClick={() => handleWebConnect("auto")}
                                    className={`w-full p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 text-left cursor-pointer ${
                                        !caps.isLinuxDesktop
                                            ? "border-blue-200 bg-blue-50/40 hover:bg-blue-50 hover:border-blue-400"
                                            : "border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300"
                                    }`}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div
                                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                                !caps.isLinuxDesktop
                                                    ? "bg-blue-600 text-white"
                                                    : "bg-slate-100 text-slate-700"
                                            }`}
                                        >
                                            <Bluetooth className="w-5 h-5" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold text-slate-900">
                                                Bluetooth Nirkabel (Web Bluetooth)
                                            </p>
                                            <p className="text-2xs text-slate-600 mt-0.5">
                                                Otomatis saring B1 Pro / B1 / B21 / D110 tanpa driver
                                            </p>
                                        </div>
                                    </div>
                                    <ChevronRight className="w-4 h-4 text-blue-600 shrink-0" />
                                </button>
                            )}

                            {caps.isLinuxDesktop && !caps.hasWebBluetooth && (
                                <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-2xs text-amber-900 space-y-1">
                                    <p className="font-bold">Ingin Bluetooth nirkabel di Chrome/Chromium Linux?</p>
                                    <p className="leading-relaxed text-amber-800">
                                        Aktifkan flag{" "}
                                        <code className="px-1 py-0.5 rounded bg-white border border-amber-200 font-mono text-3xs select-all">
                                            chrome://flags/#enable-experimental-web-platform-features
                                        </code>{" "}
                                        lalu restart browser. Atau langsung gunakan <strong>Kabel USB-C</strong> di atas tanpa setting tambahan.
                                    </p>
                                </div>
                            )}

                            {caps.canUseBluetooth && (
                                <button
                                    type="button"
                                    disabled={state?.connecting}
                                    onClick={() => handleWebConnect("auto", { showAllDevices: true })}
                                    className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-300 text-2xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
                                >
                                    Printer tidak muncul? Tampilkan semua perangkat Bluetooth
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-4 sm:px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0">
                    <span className="text-2xs text-slate-500 truncate">
                        {isNative ? "YVS Native BLE Picker" : "Web Bluetooth / Serial"}
                    </span>
                    <button
                        type="button"
                        onClick={handleClose}
                        className="px-4 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                    >
                        Tutup
                    </button>
                </div>
            </div>
        </div>
    );

    return createPortal(modal, document.body);
}
