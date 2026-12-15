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

/**
 * Checks if a Bluetooth device name looks like a NIIMBOT smart label printer.
 */
export function isNiimbotDeviceName(name = "") {
    const upper = String(name || "").trim().toUpperCase();
    if (!upper) return false;
    return NIIMBOT_NAME_PREFIXES.some((prefix) => upper.startsWith(prefix) || upper.includes("NIIMBOT"));
}

/**
 * Native Capacitor BLE transport for NIIMBOT printers (B1 Pro, B1, B21, D110, etc.)
 * Subclasses NiimbotAbstractClient so the full NIIMBOT protocol, RFID detection,
 * heartbeat, and v4 (B1 Pro 300 DPI) print tasks work identically on Android APK.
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
            // NIIMBOT B1 Pro advertises by name (e.g. "B1 Pro-I916030619") and does NOT include
            // the 128-bit GATT service UUID in its advertising packet. Filtering by `services`
            // hides it on Android BLE; use `namePrefix` (or unrestricted scan) + `optionalServices`.
            const requestOptions = options.showAllDevices
                ? {
                      optionalServices: [NIIMBOT_SERVICE_UUID],
                      scanMode: 2, // SCAN_MODE_LOW_LATENCY
                  }
                : {
                      namePrefix: "B1",
                      optionalServices: [NIIMBOT_SERVICE_UUID],
                      scanMode: 2, // SCAN_MODE_LOW_LATENCY
                  };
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
            // Keep default NIIMBOT UUIDs if service discovery is restricted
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

/**
 * Determine optimal printhead pixel width for a given NIIMBOT model & DPI.
 * NIIMBOT B1 Pro: 300 DPI, 48mm effective printhead = 576 px (divisible by 8).
 * NIIMBOT B1 / B21: 203 DPI, 48mm effective printhead = 384 px (divisible by 8).
 */
function getMaxPrintheadPixels(model, dpi) {
    const upper = String(model || "").toUpperCase();
    if (upper.includes("B1_PRO") || dpi >= 280) return 576;
    if (upper.includes("B1") || upper.includes("B21") || upper.includes("B3S")) return 384;
    if (upper.includes("D11") || upper.includes("D110")) return dpi >= 280 ? 144 : 96;
    return dpi >= 280 ? 576 : 384;
}

/**
 * Convert an HTMLCanvasElement to crisp 1-bit monochrome (pure #000000 / #FFFFFF)
 * so QR codes and small thermal label typography scan reliably on 300 DPI printheads.
 */
function binarizeCanvasForThermal(canvas, threshold = 175) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return canvas;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        // Blend alpha onto white background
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

class NiimbotPrinterManager {
    constructor() {
        const prefs = loadPrefs();
        this.client = null;
        this.listeners = new Set();
        this.state = {
            connected: false,
            connecting: false,
            printing: false,
            printProgress: 0,
            transport: null, // "capacitor-ble" | "bluetooth" | "serial"
            deviceId: prefs.lastDeviceId || null,
            deviceName: prefs.lastDeviceName || null,
            model: prefs.lastModel || "B1_PRO",
            dpi: prefs.lastDpi || 300,
            printDirection: "top",
            density: Number(prefs.density) || 3,
            battery: null,
            coverOpen: false,
            paperLoaded: true,
            rfid: null,
            error: null,
            preferredMode: prefs.preferredMode || "auto", // "auto" | "niimbot" | "system"
        };
    }

    getCapabilities() {
        const isNative = Capacitor.isNativePlatform();
        const hasWebBluetooth = !isNative && typeof navigator !== "undefined" && Boolean(navigator.bluetooth?.requestDevice);
        const hasWebSerial = !isNative && typeof navigator !== "undefined" && Boolean(navigator.serial?.requestPort);
        return {
            isNative,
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
            this._update({
                battery: typeof d.chargeLevel === "number" ? Math.min(100, d.chargeLevel * 25) : this.state.battery,
                coverOpen: Boolean(d.closingState === 1),
                paperLoaded: d.paperState !== 0,
            });
        });

        client.on("rfidinfofetched", (e) => {
            if (e?.info) {
                this._update({ rfid: e.info });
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

        const model = meta?.model || (String(connectionInfo?.deviceName || "").toUpperCase().includes("B1") ? "B1_PRO" : "B1_PRO");
        const dpi = meta?.dpi || (model === "B1_PRO" ? 300 : 203);
        const printDirection = meta?.printDirection || "top";
        const deviceName = connectionInfo?.deviceName || `NIIMBOT ${model.replace("_", " ")}`;

        savePrefs({
            lastDeviceId: connectionInfo?.deviceId || this.state.deviceId || null,
            lastDeviceName: deviceName,
            lastModel: model,
            lastDpi: dpi,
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
            printDirection,
            battery: typeof info.charge === "number"
                ? Math.min(100, info.charge * 25)
                : typeof hb.chargeLevel === "number"
                    ? Math.min(100, hb.chargeLevel * 25)
                    : null,
            rfid,
            error: null,
            preferredMode: "niimbot",
        });

        // Start lightweight heartbeat (every 4s) for live battery & cover status
        try {
            client.setHeartbeatInterval(4000);
            client.setHeartbeatMaxFails(4);
            client.startHeartbeat();
        } catch {
            // Optional heartbeat
        }
    }

    /**
     * Connect to NIIMBOT B1 Pro (auto-selects Capacitor BLE on Android APK, Web Bluetooth on PWA/Web,
     * or Web Serial when mode === "serial").
     */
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
                // Always supply optionalServices on Web Bluetooth because NIIMBOT B1 Pro
                // advertises by name ("B1 Pro-...") rather than advertising the GATT service UUID.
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
            const isCancelled =
                err?.name === "NotFoundError" ||
                rawMsg.toLowerCase().includes("cancel") ||
                rawMsg.toLowerCase().includes("no device selected") ||
                rawMsg.toLowerCase().includes("no port selected");
            const friendly = isCancelled
                ? "Pemilihan printer dibatalkan"
                : `Gagal terhubung ke NIIMBOT: ${rawMsg}`;
            this._update({ connected: false, connecting: false, error: isCancelled ? null : friendly });
            const wrapped = new Error(friendly);
            wrapped.cancelled = isCancelled;
            throw wrapped;
        }
    }

    /**
     * Silently attempt to reconnect to a previously paired NIIMBOT B1 Pro without showing a picker.
     * Works on Capacitor Android (saved deviceId) and Chrome Web Bluetooth (getDevices()).
     */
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
            // Silent auto-reconnect failure is expected when printer is powered off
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

    /**
     * Render a DOM label element onto a pixel-accurate monochrome canvas sized for NIIMBOT B1 Pro.
     */
    async renderElementToThermalCanvas(element, { widthMm = 50, heightMm = 30 } = {}) {
        const dpi = this.state.dpi || 300;
        const maxHeadPx = getMaxPrintheadPixels(this.state.model, dpi);

        // NIIMBOT B1 Pro feeds paper along the length axis; width <= 50mm (max 576px at 300 DPI).
        // If user selected a wider label (e.g. 80x50), proportionally fit it onto a 50mm roll.
        const effectiveWidthMm = Math.min(widthMm, 48.5);
        const scaleRatio = effectiveWidthMm / Math.max(widthMm, 1);
        const effectiveHeightMm = Math.max(15, heightMm * scaleRatio);

        // Width MUST be divisible by 8 for 1-bit row byte packing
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

        // Preserve aspect ratio with small crisp margin so borders don't clip
        const pad = Math.round(targetW * 0.015);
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

    /**
     * Send a monochrome canvas directly to the connected NIIMBOT B1 Pro.
     */
    async printCanvas(canvas, { copies = 1, density, labelType = LabelType.WithGaps } = {}) {
        if (!this.client || !this.client.isConnected()) {
            throw new Error("Printer NIIMBOT belum terhubung. Klik 'Hubungkan NIIMBOT B1 Pro' terlebih dahulu.");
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
        const printDirection = this.state.printDirection || "top";
        const printTaskName = this.client.getPrintTaskType() || "D110M_V4";

        this._update({ printing: true, printProgress: 5, error: null });

        // Pause heartbeat during active print stream to avoid packet contention
        const wasHeartbeat = this.client.isHeartbeatStarted?.();
        if (wasHeartbeat) this.client.stopHeartbeat();

        const encoded = ImageEncoder.encodeCanvas(canvas, PageColorType.SingleColor, printDirection);
        const printTask = this.client.protocol.newPrintTask(printTaskName, {
            totalPages: safeCopies,
            density: finalDensity,
            labelType,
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

    /**
     * Render a single label DOM node (or first `.label-print-page` inside containerId) and print `copies` on NIIMBOT.
     */
    async printElement(elementOrId, { widthMm = 50, heightMm = 30, copies = 1, density } = {}) {
        const root =
            typeof elementOrId === "string" ? document.getElementById(elementOrId) : elementOrId;
        if (!root) {
            throw new Error("Elemen pratinjau label tidak ditemukan.");
        }
        // Pick the first single label card so we print 1 crisp template x `copies` rather than stacked duplicates
        const singleLabel = root.querySelector(".label-print-page") || root;
        const canvas = await this.renderElementToThermalCanvas(singleLabel, { widthMm, heightMm });
        return this.printCanvas(canvas, { copies, density });
    }

    /**
     * Print a quick 50x30mm diagnostic test sticker for workshop verification.
     */
    async printTestLabel() {
        const dpi = this.state.dpi || 300;
        const maxHeadPx = getMaxPrintheadPixels(this.state.model, dpi);
        const targetW = Math.min(maxHeadPx, Math.floor(((48 * dpi) / 25.4) / 8) * 8);
        const targetH = Math.round((30 * dpi) / 25.4);

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, targetW, targetH);

        // Crisp border
        ctx.strokeStyle = "#000000";
        ctx.lineWidth = Math.max(3, Math.round(dpi / 75));
        ctx.strokeRect(10, 10, targetW - 20, targetH - 20);

        ctx.fillStyle = "#000000";
        ctx.textAlign = "center";
        ctx.font = `bold ${Math.round(targetH * 0.16)}px sans-serif`;
        ctx.fillText("YANGVERSA COMPUTER", targetW / 2, Math.round(targetH * 0.34));

        ctx.font = `bold ${Math.round(targetH * 0.12)}px monospace`;
        ctx.fillText(`NIIMBOT ${String(this.state.model || "B1_PRO").replace("_", " ")} • ${dpi} DPI`, targetW / 2, Math.round(targetH * 0.56));

        ctx.font = `${Math.round(targetH * 0.095)}px monospace`;
        const nowStr = new Date().toLocaleString("id-ID", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
        ctx.fillText(`TES CETAK OK • ${nowStr}`, targetW / 2, Math.round(targetH * 0.78));

        return this.printCanvas(canvas, { copies: 1 });
    }
}

export const NiimbotPrinterService = new NiimbotPrinterManager();
export default NiimbotPrinterService;
