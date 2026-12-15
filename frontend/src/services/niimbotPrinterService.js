import {
    NiimbotAbstractClient,
    NiimbotBluetoothClient,
    NiimbotSerialClient,
    ImageEncoder,
    PageColorType,
    LabelType,
    ConnectEvent,
    ConnectResult,
    DisconnectEvent,
    RawPacketSentEvent,
    Utils,
} from "@mmote/niimbluelib";
import { Capacitor } from "@capacitor/core";
import { BleClient } from "@capacitor-community/bluetooth-le";
import html2canvas from "html2canvas";

export const NIIMBOT_SERVICE_UUID = "e7810a71-73ae-499d-8c15-faa9aef0c3f2";
export const NIIMBOT_CHAR_UUID = "bef8d6c9-9c21-4c9e-b632-bd58c1009f9f";
export const NIIMBOT_NAME_PREFIXES = ["B1", "B21", "B3S", "B18", "D11", "D110", "NIIMBOT"];

const PREFS_KEY = "yvs_niimbot_prefs_v1";

const LABEL_TYPE_NAMES = {
    [LabelType.WithGaps]: "Stiker Gap",
    [LabelType.Black]: "Black Mark",
    [LabelType.Continuous]: "Roll Kontinu",
    [LabelType.Perforated]: "Perforasi",
    [LabelType.Transparent]: "Transparan",
    [LabelType.PvcTag]: "Tag PVC",
};

/**
 * Common NIIMBOT B1 / B1 Pro roll barcodes & dimension patterns.
 * NIIMBOT RFID tags report `barCode`, `allPaper`, `usedPaper`, and `consumablesType`.
 * When `barCode` contains explicit WxH (e.g. "50*30" or "50x30") or matches known roll patterns,
 * we map it to { widthMm, heightMm }.
 */
function inferPaperSizeFromRfid(labelRfid) {
    if (!labelRfid || !labelRfid.tagPresent) return null;

    const barcode = String(labelRfid.barCode || "").trim();
    const consumablesType = labelRfid.consumablesType ?? LabelType.WithGaps;
    const typeLabel = LABEL_TYPE_NAMES[consumablesType] || "Stiker Gap";
    const total = Number(labelRfid.allPaper) || 0;
    const used = Number(labelRfid.usedPaper) || 0;
    const remaining = total > 0 ? Math.max(0, total - used) : null;

    // 1. Check explicit WxH or W*H inside barcode string (e.g., "50x30", "50*30", "40-30")
    let widthMm = null;
    let heightMm = null;
    const dimMatch = barcode.match(/(\d{2})\s*[xX*×-]\s*(\d{2})/);
    if (dimMatch) {
        const w = Number(dimMatch[1]);
        const h = Number(dimMatch[2]);
        if (w >= 20 && w <= 55 && h >= 12 && h <= 80) {
            widthMm = w;
            heightMm = h;
        }
    }

    // 2. Known NIIMBOT B1/B21 roll capacity heuristics when barcode is opaque serial
    if (!widthMm && total > 0) {
        if (total === 230) { widthMm = 50; heightMm = 30; }
        else if (total === 180) { widthMm = 50; heightMm = 40; }
        else if (total === 150) { widthMm = 50; heightMm = 50; }
        else if (total === 320) { widthMm = 40; heightMm = 20; }
        else if (total === 260) { widthMm = 40; heightMm = 30; }
    }

    return {
        tagPresent: true,
        barCode: barcode || null,
        serialNumber: labelRfid.serialNumber || null,
        consumablesType,
        typeLabel,
        allPaper: total || null,
        usedPaper: used,
        remaining,
        widthMm,
        heightMm,
        sizeLabel: widthMm && heightMm ? `${widthMm}×${heightMm} mm` : null,
    };
}

function loadPrefs() {
    try {
        const raw = localStorage.getItem(PREFS_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

function savePrefs(patch) {
    try {
        const next = { ...loadPrefs(), ...patch };
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
        return next;
    } catch {
        return patch;
    }
}

export function isNiimbotDeviceName(name = "") {
    const upper = String(name || "").trim().toUpperCase();
    if (!upper) return false;
    return NIIMBOT_NAME_PREFIXES.some((prefix) => upper.startsWith(prefix) || upper.includes("NIIMBOT"));
}

/**
 * Native Capacitor BLE transport for NIIMBOT printers (B1 Pro, B1, B21, D110, etc.)
 * Connects directly by `deviceId` (chosen from our custom YVS picker modal via `requestLEScan`).
 */
class NiimbotCapacitorBleClient extends NiimbotAbstractClient {
    constructor() {
        super();
        this.deviceId = null;
        this.deviceName = null;
        this.connected = false;
        this.serviceUuid = NIIMBOT_SERVICE_UUID;
        this.characteristicUuid = NIIMBOT_CHAR_UUID;
    }

    async connect(options = {}) {
        await this.disconnect();
        await BleClient.initialize({ androidNeverForLocation: false });

        let deviceId = options.deviceId || null;
        let deviceName = options.deviceName || null;

        if (!deviceId) {
            const requestOptions = options.showAllDevices
                ? { optionalServices: [NIIMBOT_SERVICE_UUID], scanMode: 2 }
                : { namePrefix: "B1", optionalServices: [NIIMBOT_SERVICE_UUID], scanMode: 2 };
            const device = await BleClient.requestDevice(requestOptions);
            deviceId = device.deviceId;
            deviceName = device.name || "NIIMBOT B1 Pro";
        }

        await BleClient.connect(deviceId, () => {
            this.connected = false;
            this.deviceId = null;
            this.emit("disconnect", new DisconnectEvent());
        });

        this.deviceId = deviceId;
        this.deviceName = deviceName || "NIIMBOT B1 Pro";
        this.connected = true;

        // Discover the exact NIIMBOT notify+write characteristic (fallback to known UUIDs)
        try {
            const services = await BleClient.getServices(deviceId);
            let foundService = null;
            let foundChar = null;
            for (const svc of services || []) {
                for (const ch of svc.characteristics || []) {
                    const props = ch.properties || {};
                    if (props.notify && (props.writeWithoutResponse || props.write)) {
                        foundService = svc.uuid;
                        foundChar = ch.uuid;
                        break;
                    }
                }
                if (foundChar) break;
            }
            if (foundService && foundChar) {
                this.serviceUuid = foundService;
                this.characteristicUuid = foundChar;
            }
        } catch {
            this.serviceUuid = NIIMBOT_SERVICE_UUID;
            this.characteristicUuid = NIIMBOT_CHAR_UUID;
        }

        await BleClient.startNotifications(
            deviceId,
            this.serviceUuid,
            this.characteristicUuid,
            (value) => {
                this.processRawPacket(value);
            }
        );

        await this.negotiateAndGetPrinterInfo(() => this.disconnect());

        const result = {
            deviceId: this.deviceId,
            deviceName: this.deviceName,
            result: this.printerInfo.connectResult ?? ConnectResult.FirmwareErrors,
        };
        this.emit("connect", new ConnectEvent(result));
        return result;
    }

    isConnected() {
        return this.connected && Boolean(this.deviceId);
    }

    async disconnect() {
        this.stopHeartbeat();
        await this.waitPacketExchangesFinish();
        const prevId = this.deviceId;
        this.connected = false;
        this.deviceId = null;
        if (prevId) {
            try {
                await BleClient.stopNotifications(prevId, this.serviceUuid, this.characteristicUuid);
            } catch {
                // Ignore if already disconnected
            }
            try {
                await BleClient.disconnect(prevId);
            } catch {
                // Ignore if already disconnected
            }
        }
    }

    async sendRaw(data, force) {
        const send = async () => {
            if (!this.isConnected() || !this.deviceId) {
                throw new Error("Koneksi Bluetooth NIIMBOT terputus");
            }
            await Utils.sleep(this.packetIntervalMs);
            const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
            await BleClient.writeWithoutResponse(
                this.deviceId,
                this.serviceUuid,
                this.characteristicUuid,
                view
            );
            this.emit("rawpacketsent", new RawPacketSentEvent(data));
        };
        if (force) {
            await send();
        } else {
            await this.mutex.runExclusive(send);
        }
    }

    getType() {
        return "capacitor-ble";
    }

    static isAvailable() {
        return Capacitor.isNativePlatform();
    }
}

function getMaxPrintheadPixels(model, dpi, reportedPrintheadWidth) {
    if (reportedPrintheadWidth && reportedPrintheadWidth >= 96 && reportedPrintheadWidth <= 1024) {
        return Math.floor(reportedPrintheadWidth / 8) * 8;
    }
    const upper = String(model || "").toUpperCase();
    if (upper.includes("B1_PRO") || dpi >= 280) return 576;
    if (upper.includes("B1") || upper.includes("B21") || upper.includes("B3S")) return 384;
    if (upper.includes("D11") || upper.includes("D110")) return dpi >= 280 ? 144 : 96;
    return dpi >= 280 ? 576 : 384;
}

function binarizeCanvasForThermal(canvas, threshold = 178) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return canvas;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        const r = a < 255 ? data[i] * (a / 255) + 255 * (1 - a / 255) : data[i];
        const g = a < 255 ? data[i + 1] * (a / 255) + 255 * (1 - a / 255) : data[i + 1];
        const b = a < 255 ? data[i + 2] * (a / 255) + 255 * (1 - a / 255) : data[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const v = lum < threshold ? 0 : 255;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas;
}

/**
 * Compute the largest font size <= maxPx such that `text` fits inside `maxWidth` with crisp padding.
 */
function fitFontToWidth(ctx, text, { weight = "bold", family = "sans-serif", maxPx = 40, minPx = 12, maxWidth }) {
    let px = maxPx;
    while (px > minPx) {
        ctx.font = `${weight} ${px}px ${family}`;
        if (ctx.measureText(text).width <= maxWidth) break;
        px -= 1;
    }
    ctx.font = `${weight} ${px}px ${family}`;
    return px;
}

class NiimbotPrinterManager {
    constructor() {
        const prefs = loadPrefs();
        this.client = null;
        this.listeners = new Set();
        this.scanningActive = false;
        this.state = {
            connected: false,
            connecting: false,
            printing: false,
            printProgress: 0,
            transport: null,
            deviceId: prefs.lastDeviceId || null,
            deviceName: prefs.lastDeviceName || null,
            model: prefs.lastModel || "B1_PRO",
            dpi: prefs.lastDpi || 300,
            printheadWidth: null,
            printDirection: "top",
            density: Number(prefs.density) || 3,
            battery: null,
            coverOpen: false,
            paperLoaded: true,
            rfid: null,
            paperInfo: null,
            error: null,
            preferredMode: prefs.preferredMode || "auto",
        };
    }

    getCapabilities() {
        const isNative = Capacitor.isNativePlatform();
        const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
        const isAndroid = /android/i.test(ua);
        const isLinuxDesktop = !isNative && /linux/i.test(ua) && !isAndroid;
        const hasWebBluetooth = !isNative && typeof navigator !== "undefined" && Boolean(navigator.bluetooth?.requestDevice);
        const hasWebSerial = !isNative && typeof navigator !== "undefined" && Boolean(navigator.serial?.requestPort);
        return {
            isNative,
            isLinuxDesktop,
            hasCapacitorBle: isNative,
            hasWebBluetooth,
            hasWebSerial,
            canUseBluetooth: isNative || hasWebBluetooth,
            canUseUsbSerial: hasWebSerial,
            supported: isNative || hasWebBluetooth || hasWebSerial,
        };
    }

    getState() {
        return { ...this.state, capabilities: this.getCapabilities() };
    }

    subscribe(listener) {
        this.listeners.add(listener);
        listener(this.getState());
        return () => this.listeners.delete(listener);
    }

    _update(patch) {
        this.state = { ...this.state, ...patch };
        const snapshot = this.getState();
        this.listeners.forEach((fn) => {
            try {
                fn(snapshot);
            } catch {
                // Isolate subscriber errors
            }
        });
    }

    setDensity(density) {
        const clamped = Math.max(1, Math.min(5, Number(density) || 3));
        savePrefs({ density: clamped });
        this._update({ density: clamped });
    }

    setPreferredMode(mode) {
        savePrefs({ preferredMode: mode });
        this._update({ preferredMode: mode });
    }

    /**
     * Stream live nearby BLE devices into our custom YVS picker modal (Android Capacitor APK).
     */
    async startBleScan(onDeviceFound, { durationMs = 10000 } = {}) {
        if (!Capacitor.isNativePlatform()) {
            throw new Error("Live BLE scan hanya tersedia di aplikasi Android YVS.");
        }
        await this.stopBleScan();
        await BleClient.initialize({ androidNeverForLocation: false });

        const enabled = await BleClient.isEnabled();
        if (!enabled) {
            try {
                await BleClient.requestEnable();
            } catch {
                throw new Error("Aktifkan Bluetooth di perangkat Anda terlebih dahulu.");
            }
        }

        this.scanningActive = true;
        await BleClient.requestLEScan(
            {
                allowDuplicates: true,
                scanMode: 2, // SCAN_MODE_LOW_LATENCY
            },
            (result) => {
                if (!result?.device?.deviceId) return;
                const name = result.localName || result.device.name || "";
                onDeviceFound({
                    deviceId: result.device.deviceId,
                    name: name || "Perangkat BLE Tanpa Nama",
                    hasName: Boolean(name),
                    rssi: typeof result.rssi === "number" ? result.rssi : null,
                    isNiimbot: isNiimbotDeviceName(name),
                });
            }
        );

        if (durationMs > 0) {
            this._scanTimeout = setTimeout(() => {
                this.stopBleScan();
            }, durationMs);
        }
    }

    async stopBleScan() {
        if (this._scanTimeout) {
            clearTimeout(this._scanTimeout);
            this._scanTimeout = null;
        }
        if (this.scanningActive && Capacitor.isNativePlatform()) {
            this.scanningActive = false;
            try {
                await BleClient.stopLEScan();
            } catch {
                // Ignore if already stopped
            }
        }
    }

    async refreshPaperInfo() {
        if (!this.client || !this.client.isConnected()) return null;
        try {
            const rfid = await this.client.fetchRfidInfo();
            const paperInfo = inferPaperSizeFromRfid(rfid?.labelRfidInfo);
            this._update({ rfid, paperInfo });
            return paperInfo;
        } catch {
            return this.state.paperInfo;
        }
    }

    _bindClientEvents(client) {
        client.on("disconnect", () => {
            this._update({
                connected: false,
                connecting: false,
                printing: false,
                printProgress: 0,
                battery: null,
            });
        });

        client.on("heartbeat", (e) => {
            const d = e?.data || client.getHeartbeatData?.() || {};
            const patch = {};
            if (typeof d.batteryPercents === "number") {
                patch.battery = Math.max(0, Math.min(100, Math.round(d.batteryPercents)));
            }
            if (typeof d.lidClosed === "boolean") {
                patch.coverOpen = !d.lidClosed;
            }
            if (typeof d.paperInserted === "boolean") {
                patch.paperLoaded = d.paperInserted;
            }
            if (Object.keys(patch).length > 0) {
                this._update(patch);
            }
        });

        client.on("rfidinfofetched", (e) => {
            const rfid = e?.info || client.getRfidInfo?.() || null;
            if (rfid) {
                this._update({
                    rfid,
                    paperInfo: inferPaperSizeFromRfid(rfid.labelRfidInfo),
                });
            }
        });

        client.on("printprogress", (e) => {
            const pct = typeof e?.pagePrintProgress === "number" ? e.pagePrintProgress : 0;
            this._update({ printProgress: Math.max(0, Math.min(100, Math.round(pct))) });
        });
    }

    async _syncMetadata(client, connectionInfo) {
        const meta = client.getModelMetadata?.();
        const info = client.getPrinterInfo?.() || {};
        const rfid = client.getRfidInfo?.() || null;
        const hb = client.getHeartbeatData?.() || {};

        const model = meta?.model || "B1_PRO";
        const dpi = meta?.dpi || (model === "B1_PRO" ? 300 : 203);
        const printDirection = meta?.printDirection || "top";
        const rawName = connectionInfo?.deviceName || "";
        const isSerial = client.getType() === "serial";
        const deviceName =
            isSerial || !rawName || rawName.startsWith("Serial (")
                ? `NIIMBOT ${model.replace(/_/g, " ")}${isSerial ? " (USB-C)" : ""}`
                : rawName;
        const battery =
            typeof info.batteryPercents === "number"
                ? Math.max(0, Math.min(100, Math.round(info.batteryPercents)))
                : typeof hb.batteryPercents === "number"
                    ? Math.max(0, Math.min(100, Math.round(hb.batteryPercents)))
                    : null;
        const paperInfo = inferPaperSizeFromRfid(rfid?.labelRfidInfo);

        savePrefs({
            lastDeviceId: connectionInfo?.deviceId || this.state.deviceId || null,
            lastDeviceName: deviceName,
            lastModel: model,
            lastDpi: dpi,
            lastTransport: client.getType(),
            preferredMode: "niimbot",
        });

        this._update({
            connected: true,
            connecting: false,
            transport: client.getType(),
            deviceId: connectionInfo?.deviceId || this.state.deviceId || null,
            deviceName,
            model,
            dpi,
            printheadWidth: info.printheadWidth || null,
            printDirection,
            battery,
            coverOpen: typeof hb.lidClosed === "boolean" ? !hb.lidClosed : false,
            paperLoaded: typeof hb.paperInserted === "boolean" ? hb.paperInserted : true,
            rfid,
            paperInfo,
            error: null,
            preferredMode: "niimbot",
        });

        try {
            client.setHeartbeatInterval(4000);
            client.setHeartbeatMaxFails(4);
            client.startHeartbeat();
        } catch {
            // Optional heartbeat
        }
    }

    async connect(mode = "auto", options = {}) {
        if (this.state.connecting) return this.getState();
        const caps = this.getCapabilities();

        const targetMode =
            mode === "serial"
                ? "serial"
                : caps.isNative
                    ? "capacitor-ble"
                    : caps.hasWebBluetooth
                        ? "bluetooth"
                        : caps.hasWebSerial
                            ? "serial"
                            : null;

        if (!targetMode) {
            const msg = "Browser ini tidak mendukung Web Bluetooth / Web Serial. Gunakan Chrome/Edge terbaru atau APK YVS Android.";
            this._update({ error: msg });
            throw new Error(msg);
        }

        await this.stopBleScan();
        this._update({ connecting: true, error: null });

        try {
            await this.disconnect();

            let client;
            let connectOptions = { ...options };
            if (targetMode === "capacitor-ble") {
                client = new NiimbotCapacitorBleClient();
            } else if (targetMode === "serial") {
                client = new NiimbotSerialClient();
            } else {
                client = new NiimbotBluetoothClient();
                client.setServiceUuidFilter([NIIMBOT_SERVICE_UUID]);
                if (!connectOptions.authorizedDevice && typeof navigator !== "undefined" && navigator.bluetooth?.requestDevice) {
                    const btReqOpts = connectOptions.showAllDevices
                        ? {
                              acceptAllDevices: true,
                              optionalServices: [NIIMBOT_SERVICE_UUID],
                          }
                        : {
                              filters: [
                                  { namePrefix: "B1" },
                                  { namePrefix: "B21" },
                                  { namePrefix: "B3S" },
                                  { namePrefix: "D11" },
                                  { namePrefix: "NIIMBOT" },
                                  { services: [NIIMBOT_SERVICE_UUID] },
                              ],
                              optionalServices: [NIIMBOT_SERVICE_UUID],
                          };
                    connectOptions.authorizedDevice = await navigator.bluetooth.requestDevice(btReqOpts);
                }
            }

            client.setPacketInterval(10);
            this._bindClientEvents(client);

            const connectionInfo = await client.connect(connectOptions);
            this.client = client;
            await this._syncMetadata(client, connectionInfo);
            return this.getState();
        } catch (err) {
            const rawMsg = err?.message || String(err);
            const lowerMsg = rawMsg.toLowerCase();
            const isCancelled =
                err?.name === "NotFoundError" ||
                lowerMsg.includes("cancel") ||
                lowerMsg.includes("no device selected") ||
                lowerMsg.includes("no port selected");
            const isSerialPermError =
                targetMode === "serial" &&
                (lowerMsg.includes("failed to open serial port") ||
                    lowerMsg.includes("permission") ||
                    lowerMsg.includes("access denied"));
            const friendly = isCancelled
                ? "Pemilihan printer dibatalkan"
                : isSerialPermError && caps.isLinuxDesktop
                    ? "Izin port USB-C Linux ditolak. Jalankan sekali di terminal: sudo usermod -aG dialout $USER lalu logout & login ulang."
                    : `Gagal terhubung ke NIIMBOT: ${rawMsg}`;
            this._update({ connected: false, connecting: false, error: isCancelled ? null : friendly });
            const wrapped = new Error(friendly);
            wrapped.cancelled = isCancelled;
            throw wrapped;
        }
    }

    async tryAutoReconnect() {
        if (this.state.connected || this.state.connecting) return this.state.connected;
        const prefs = loadPrefs();
        const caps = this.getCapabilities();

        try {
            if (caps.isNative && prefs.lastDeviceId) {
                await this.connect("capacitor-ble", {
                    deviceId: prefs.lastDeviceId,
                    deviceName: prefs.lastDeviceName || "NIIMBOT B1 Pro",
                });
                return true;
            }
            // Silent USB-C Web Serial auto-reconnect on Desktop (Fedora/Linux/Windows/macOS)
            if (
                caps.hasWebSerial &&
                (prefs.lastTransport === "serial" || !caps.hasWebBluetooth) &&
                typeof navigator.serial?.getPorts === "function"
            ) {
                const ports = await navigator.serial.getPorts();
                if (ports.length > 0) {
                    await this.connect("serial", { authorizedPort: ports[0] });
                    return true;
                }
            }
            if (caps.hasWebBluetooth && typeof navigator.bluetooth?.getDevices === "function") {
                const devices = await navigator.bluetooth.getDevices();
                const match = devices.find(
                    (d) =>
                        (prefs.lastDeviceName && d.name === prefs.lastDeviceName) ||
                        isNiimbotDeviceName(d.name)
                );
                if (match) {
                    await this.connect("bluetooth", { authorizedDevice: match });
                    return true;
                }
            }
        } catch {
            this._update({ connecting: false });
        }
        return false;
    }

    async disconnect() {
        if (this.client) {
            try {
                await this.client.disconnect();
            } catch {
                // Ignore disconnect errors
            }
            this.client = null;
        }
        this._update({
            connected: false,
            connecting: false,
            printing: false,
            printProgress: 0,
            battery: null,
        });
    }

    async renderElementToThermalCanvas(element, { widthMm = 50, heightMm = 30 } = {}) {
        const dpi = this.state.dpi || 300;
        const maxHeadPx = getMaxPrintheadPixels(this.state.model, dpi, this.state.printheadWidth);

        // Prefer RFID-detected paper dimensions if present and within physical roll bounds
        const effectiveWidthMm = Math.min(widthMm, 48.5);
        const scaleRatio = effectiveWidthMm / Math.max(widthMm, 1);
        const effectiveHeightMm = Math.max(15, heightMm * scaleRatio);

        const rawW = Math.min(maxHeadPx, Math.round((effectiveWidthMm * dpi) / 25.4));
        const targetW = Math.max(64, Math.floor(rawW / 8) * 8);
        const targetH = Math.max(64, Math.round((effectiveHeightMm * dpi) / 25.4));

        const captured = await html2canvas(element, {
            scale: Math.max(3, Math.ceil(dpi / 96)),
            useCORS: true,
            backgroundColor: "#ffffff",
            logging: false,
        });

        const out = document.createElement("canvas");
        out.width = targetW;
        out.height = targetH;
        const ctx = out.getContext("2d", { willReadFrequently: true });
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, targetW, targetH);

        // Safe margin (2.5% each side) so outer border never touches thermal paper edge
        const pad = Math.round(targetW * 0.025);
        const availW = targetW - pad * 2;
        const availH = targetH - pad * 2;
        const fit = Math.min(availW / captured.width, availH / captured.height);
        const drawW = Math.round(captured.width * fit);
        const drawH = Math.round(captured.height * fit);
        const offsetX = Math.round((targetW - drawW) / 2);
        const offsetY = Math.round((targetH - drawH) / 2);

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(captured, offsetX, offsetY, drawW, drawH);

        return binarizeCanvasForThermal(out, 180);
    }

    async printCanvas(canvas, { copies = 1, density, labelType } = {}) {
        if (!this.client || !this.client.isConnected()) {
            throw new Error("Printer NIIMBOT belum terhubung. Hubungkan NIIMBOT B1 Pro terlebih dahulu.");
        }
        if (this.state.printing) {
            throw new Error("Proses cetak sedang berlangsung, tunggu hingga selesai.");
        }
        if (this.state.coverOpen) {
            throw new Error("Tutup kompartemen kertas NIIMBOT masih terbuka. Tutup penutup terlebih dahulu.");
        }
        if (this.state.paperLoaded === false) {
            throw new Error("Kertas label tidak terdeteksi di dalam NIIMBOT. Pastikan gulungan stiker terpasang benar.");
        }

        const safeCopies = Math.max(1, Math.min(20, Number(copies) || 1));
        const finalDensity = Math.max(1, Math.min(5, Number(density ?? this.state.density) || 3));
        const resolvedLabelType =
            labelType ?? this.state.paperInfo?.consumablesType ?? LabelType.WithGaps;
        const printDirection = this.state.printDirection || "top";
        const printTaskName = this.client.getPrintTaskType() || "D110M_V4";

        this._update({ printing: true, printProgress: 5, error: null });

        const wasHeartbeat = this.client.isHeartbeatStarted?.();
        if (wasHeartbeat) this.client.stopHeartbeat();

        const encoded = ImageEncoder.encodeCanvas(canvas, PageColorType.SingleColor, printDirection);
        const printTask = this.client.protocol.newPrintTask(printTaskName, {
            totalPages: safeCopies,
            density: finalDensity,
            labelType: resolvedLabelType,
        });

        try {
            await printTask.printInit();
            this._update({ printProgress: 20 });
            await printTask.printPage(encoded, safeCopies);
            this._update({ printProgress: 85 });
            await printTask.waitForFinished();
            this._update({ printProgress: 100 });
            return { success: true, copies: safeCopies, model: this.state.model, dpi: this.state.dpi };
        } finally {
            try {
                await printTask.printEnd();
            } catch {
                // Always attempt clean end
            }
            if (wasHeartbeat && this.client?.isConnected?.()) {
                this.client.startHeartbeat();
            }
            this._update({ printing: false, printProgress: 0 });
        }
    }

    async printElement(elementOrId, { widthMm = 50, heightMm = 30, copies = 1, density } = {}) {
        const root =
            typeof elementOrId === "string" ? document.getElementById(elementOrId) : elementOrId;
        if (!root) {
            throw new Error("Elemen pratinjau label tidak ditemukan.");
        }
        const singleLabel = root.querySelector(".label-print-page") || root;
        const canvas = await this.renderElementToThermalCanvas(singleLabel, { widthMm, heightMm });
        return this.printCanvas(canvas, { copies, density });
    }

    /**
     * Print a crisp, auto-fitted diagnostic test label matched to the loaded paper dimensions.
     * Measures every text line against the inner border width so zero characters ever clip.
     */
    async printTestLabel({ widthMm, heightMm } = {}) {
        const dpi = this.state.dpi || 300;
        const maxHeadPx = getMaxPrintheadPixels(this.state.model, dpi, this.state.printheadWidth);

        // Use RFID-detected paper dimensions if available, otherwise default 50x30mm
        const paperW = widthMm || this.state.paperInfo?.widthMm || 50;
        const paperH = heightMm || this.state.paperInfo?.heightMm || 30;

        const targetW = Math.min(maxHeadPx, Math.floor(((Math.min(paperW, 48.5) * dpi) / 25.4) / 8) * 8);
        const targetH = Math.max(120, Math.round((paperH * dpi) / 25.4));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, targetW, targetH);

        // Safe outer margin & crisp rounded border
        const borderInset = Math.round(targetW * 0.03);
        const innerPadX = borderInset + Math.round(targetW * 0.055);
        const maxTextW = targetW - innerPadX * 2;
        const lineW = Math.max(3, Math.round(dpi / 85));

        ctx.strokeStyle = "#000000";
        ctx.lineWidth = lineW;
        ctx.strokeRect(borderInset, borderInset, targetW - borderInset * 2, targetH - borderInset * 2);

        ctx.fillStyle = "#000000";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        // Line 1: Brand Title
        const title = "YANGVERSA COMPUTER";
        fitFontToWidth(ctx, title, {
            weight: "800",
            family: "sans-serif",
            maxPx: Math.round(targetH * 0.145),
            minPx: 14,
            maxWidth: maxTextW,
        });
        ctx.fillText(title, targetW / 2, Math.round(targetH * 0.25), maxTextW);

        // Divider rule
        const ruleY = Math.round(targetH * 0.39);
        ctx.beginPath();
        ctx.lineWidth = Math.max(2, Math.round(dpi / 150));
        ctx.moveTo(innerPadX, ruleY);
        ctx.lineTo(targetW - innerPadX, ruleY);
        ctx.stroke();

        // Line 2: Model + DPI + Paper Size
        const modelText = `NIIMBOT ${String(this.state.model || "B1_PRO").replace(/_/g, " ")} • ${dpi} DPI`;
        fitFontToWidth(ctx, modelText, {
            weight: "700",
            family: "monospace",
            maxPx: Math.round(targetH * 0.105),
            minPx: 12,
            maxWidth: maxTextW,
        });
        ctx.fillText(modelText, targetW / 2, Math.round(targetH * 0.55), maxTextW);

        // Line 3: Paper type / size + timestamp
        const nowStr = new Date().toLocaleString("id-ID", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
        const paperSummary = this.state.paperInfo?.sizeLabel
            ? `${this.state.paperInfo.sizeLabel}`
            : `${paperW}×${paperH}mm`;
        const footerText = `TES OK (${paperSummary}) • ${nowStr}`;
        fitFontToWidth(ctx, footerText, {
            weight: "600",
            family: "monospace",
            maxPx: Math.round(targetH * 0.085),
            minPx: 11,
            maxWidth: maxTextW,
        });
        ctx.fillText(footerText, targetW / 2, Math.round(targetH * 0.77), maxTextW);

        return this.printCanvas(canvas, { copies: 1 });
    }
}

export const NiimbotPrinterService = new NiimbotPrinterManager();
export default NiimbotPrinterService;
