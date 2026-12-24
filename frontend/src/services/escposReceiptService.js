/**
 * ESC/POS 58mm / 80mm Thermal Receipt Service for Yangversa Computer POS
 * Supports:
 *  1. Direct Bluetooth ESC/POS printing via Web Bluetooth GATT (58mm/80mm Bluetooth thermal printers)
 *  2. Direct USB Serial ESC/POS printing via Web Serial (Windows/macOS/Linux Fedora)
 *  3. Universal 58mm Browser Thermal Print Fallback (crisp 58mm receipt popup for any desktop/mobile browser)
 */

const ESC = 0x1b;
const GS = 0x1d;

function formatRp(num) {
    return "Rp" + new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Number(num) || 0);
}

function padLine(left, right, width = 32) {
    const l = String(left || "").slice(0, width - 2);
    const r = String(right || "");
    const spaces = Math.max(1, width - l.length - r.length);
    return l + " ".repeat(spaces) + r;
}

function encodeAscii(str) {
    const clean = String(str || "")
        .replace(/[^\x20-\x7E\n]/g, " ");
    const out = [];
    for (let i = 0; i < clean.length; i++) out.push(clean.charCodeAt(i));
    return out;
}

/**
 * Build raw ESC/POS byte stream for a 58mm (32-char) or 80mm (48-char) thermal receipt.
 */
export function buildEscPosReceiptBytes(invoice, { widthChars = 32 } = {}) {
    const bytes = [];
    const push = (...vals) => bytes.push(...vals);
    const line = (text = "") => push(...encodeAscii(text + "\n"));
    const divider = () => line("-".repeat(widthChars));

    const invoiceNo = invoice.nomor_bon || `INV-${String(invoice.id || 0).padStart(4, "0")}`;
    const customerName = invoice.tiket?.perangkat?.customer?.nama || invoice.customer?.nama || invoice.customer_nama || "Walk-in Cash";
    const kasir = invoice.kasir_nama || invoice.tiket?.teknisi?.nama || "Kasir YVS";
    const tanggal = new Date(invoice.created_at || Date.now()).toLocaleString("id-ID", {
        day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
    });

    // Init + Center + Bold Header
    push(ESC, 0x40); // Initialize
    push(ESC, 0x61, 0x01); // Center
    push(ESC, 0x45, 0x01); // Bold ON
    line("YANGVERSA COMPUTER");
    push(ESC, 0x45, 0x00); // Bold OFF
    line("KOMPUTERAWET.COM");
    line("Jl. Raya Pekayon No.25, Bekasi");
    divider();

    // Left align metadata
    push(ESC, 0x61, 0x00);
    line(padLine("No:", invoiceNo, widthChars));
    line(padLine("Tgl:", tanggal, widthChars));
    line(padLine("Plg:", customerName.slice(0, 20), widthChars));
    line(padLine("Kasir:", kasir.slice(0, 20), widthChars));
    divider();

    // Items
    const items = Array.isArray(invoice.items) && invoice.items.length > 0
        ? invoice.items.map((it) => ({
            nama: it.nama_item,
            qty: Number(it.jumlah || 1),
            harga: Number(it.harga_satuan || 0),
            subtotal: Number(it.subtotal || (Number(it.harga_satuan || 0) * Number(it.jumlah || 1))),
        }))
        : [
            ...(Number(invoice.biaya_jasa || 0) > 0 ? [{ nama: "Jasa Servis Teknis", qty: 1, harga: Number(invoice.biaya_jasa), subtotal: Number(invoice.biaya_jasa) }] : []),
            ...(invoice.tiket?.penggunaan_sparepart || []).map((p) => ({
                nama: p.sparepart?.nama || "Sparepart",
                qty: Number(p.jumlah || 1),
                harga: Number(p.sparepart?.harga || 0),
                subtotal: Number(p.sparepart?.harga || 0) * Number(p.jumlah || 1),
            })),
        ];

    for (const it of items) {
        line(String(it.nama || "Item").slice(0, widthChars));
        line(padLine(`  ${it.qty} x ${formatRp(it.harga)}`, formatRp(it.subtotal), widthChars));
    }

    divider();
    const subtotal = (Number(invoice.biaya_jasa) || 0) + (Number(invoice.biaya_sparepart) || 0);
    line(padLine("Subtotal", formatRp(subtotal), widthChars));
    if (Number(invoice.diskon || 0) > 0) {
        line(padLine("Apresiasi/Diskon", `-${formatRp(invoice.diskon)}`, widthChars));
    }
    push(ESC, 0x45, 0x01); // Bold ON
    line(padLine("TOTAL", formatRp(invoice.total_biaya), widthChars));
    push(ESC, 0x45, 0x00); // Bold OFF
    if (Number(invoice.nominal_dp || 0) > 0) {
        line(padLine("DP / Uang Muka", formatRp(invoice.nominal_dp), widthChars));
        line(padLine("Sisa Bayar", formatRp(Math.max(0, Number(invoice.total_biaya) - Number(invoice.nominal_dp))), widthChars));
    }
    line(padLine("Metode", invoice.metode_pembayaran || "Tunai", widthChars));
    line(padLine("Status", String(invoice.status_pembayaran || "LUNAS").toUpperCase(), widthChars));
    divider();

    // Footer
    push(ESC, 0x61, 0x01); // Center
    line("Terima kasih telah mempercayakan");
    line("perangkat Anda di Yangversa.");
    line("www.komputerawet.com");
    line("");
    line("");
    line("");
    push(GS, 0x56, 0x41, 0x03); // Partial cut (ignored safely on non-cutter printers)

    return new Uint8Array(bytes);
}

/**
 * Send ESC/POS bytes to a Web Bluetooth 58mm/80mm printer (standard 0x18F0 / 0xFF00 / serial-over-BLE services).
 */
export async function printEscPosBluetooth(invoice, { widthChars = 32 } = {}) {
    if (typeof navigator === "undefined" || !navigator.bluetooth) {
        throw new Error("Web Bluetooth tidak didukung di browser ini.");
    }
    const COMMON_SERVICES = [
        "000018f0-0000-1000-8000-00805f9b34fb",
        "0000ff00-0000-1000-8000-00805f9b34fb",
        "49535343-fe7d-4ae5-8fa9-9fafd205e455",
        "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
    ];
    const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: COMMON_SERVICES,
    });
    const server = await device.gatt.connect();
    let writableChar = null;
    for (const svcUuid of COMMON_SERVICES) {
        try {
            const svc = await server.getPrimaryService(svcUuid);
            const chars = await svc.getCharacteristics();
            writableChar = chars.find((c) => c.properties.write || c.properties.writeWithoutResponse);
            if (writableChar) break;
        } catch {
            // Try next service
        }
    }
    if (!writableChar) {
        device.gatt.disconnect();
        throw new Error("Printer Bluetooth tidak memiliki karakteristik tulis ESC/POS yang kompatibel.");
    }

    const bytes = buildEscPosReceiptBytes(invoice, { widthChars });
    const chunkSize = 100;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        const chunk = bytes.slice(offset, offset + chunkSize);
        if (writableChar.properties.writeWithoutResponse) {
            await writableChar.writeValueWithoutResponse(chunk);
        } else {
            await writableChar.writeValue(chunk);
        }
        await new Promise((r) => setTimeout(r, 20));
    }
    setTimeout(() => {
        try { device.gatt.disconnect(); } catch {}
    }, 500);
    return { ok: true, deviceName: device.name || "Thermal Printer" };
}

/**
 * Universal crisp 58mm Browser Thermal Print Fallback (works on all OS & USB/Bluetooth OS printers).
 */
export function printThermalReceiptPopup(invoice) {
    const invoiceNo = invoice.nomor_bon || `INV-${String(invoice.id || 0).padStart(4, "0")}`;
    const customerName = invoice.tiket?.perangkat?.customer?.nama || invoice.customer?.nama || invoice.customer_nama || "Walk-in Cash";
    const kasir = invoice.kasir_nama || invoice.tiket?.teknisi?.nama || "Kasir YVS";
    const tanggal = new Date(invoice.created_at || Date.now()).toLocaleString("id-ID", {
        day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
    });
    const items = Array.isArray(invoice.items) && invoice.items.length > 0
        ? invoice.items.map((it) => ({
            nama: it.nama_item,
            qty: Number(it.jumlah || 1),
            harga: Number(it.harga_satuan || 0),
            subtotal: Number(it.subtotal || (Number(it.harga_satuan || 0) * Number(it.jumlah || 1))),
        }))
        : [
            ...(Number(invoice.biaya_jasa || 0) > 0 ? [{ nama: "Jasa Servis Teknis", qty: 1, harga: Number(invoice.biaya_jasa), subtotal: Number(invoice.biaya_jasa) }] : []),
            ...(invoice.tiket?.penggunaan_sparepart || []).map((p) => ({
                nama: p.sparepart?.nama || "Sparepart",
                qty: Number(p.jumlah || 1),
                harga: Number(p.sparepart?.harga || 0),
                subtotal: Number(p.sparepart?.harga || 0) * Number(p.jumlah || 1),
            })),
        ];

    const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const win = window.open("", "_blank", "width=340,height=640");
    if (!win) return false;

    const itemRows = items.map((it) => `
        <div class="item">
            <div class="item-name">${esc(it.nama)}</div>
            <div class="row"><span>${it.qty} x ${esc(formatRp(it.harga))}</span><strong>${esc(formatRp(it.subtotal))}</strong></div>
        </div>
    `).join("");

    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Struk ${esc(invoiceNo)}</title>
    <style>
        @page { size: 58mm auto; margin: 2mm; }
        body { font-family: 'Courier New', monospace; font-size: 11px; width: 54mm; margin: 0 auto; color: #000; line-height: 1.3; }
        .center { text-align: center; }
        .bold { font-weight: 700; }
        .hr { border-top: 1px dashed #000; margin: 6px 0; }
        .row { display: flex; justify-content: space-between; gap: 4px; }
        .item { margin-bottom: 4px; }
        .item-name { font-weight: 700; word-break: break-word; }
        .total { font-size: 13px; font-weight: 900; }
    </style></head><body>
        <div class="center bold" style="font-size:13px">YANGVERSA COMPUTER</div>
        <div class="center">KOMPUTERAWET.COM</div>
        <div class="center" style="font-size:10px">Jl. Raya Pekayon No.25, Bekasi</div>
        <div class="hr"></div>
        <div class="row"><span>No:</span><strong>${esc(invoiceNo)}</strong></div>
        <div class="row"><span>Tgl:</span><span>${esc(tanggal)}</span></div>
        <div class="row"><span>Plg:</span><span>${esc(customerName)}</span></div>
        <div class="row"><span>Kasir:</span><span>${esc(kasir)}</span></div>
        <div class="hr"></div>
        ${itemRows}
        <div class="hr"></div>
        ${Number(invoice.diskon || 0) > 0 ? `<div class="row"><span>Apresiasi:</span><span>-${esc(formatRp(invoice.diskon))}</span></div>` : ""}
        <div class="row total"><span>TOTAL</span><span>${esc(formatRp(invoice.total_biaya))}</span></div>
        <div class="row"><span>Metode:</span><span>${esc(invoice.metode_pembayaran || "Tunai")}</span></div>
        <div class="row"><span>Status:</span><strong>${esc(String(invoice.status_pembayaran || "LUNAS").toUpperCase())}</strong></div>
        <div class="hr"></div>
        <div class="center" style="font-size:10px">Terima kasih telah bertransaksi.<br/>www.komputerawet.com</div>
        <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };</script>
    </body></html>`);
    win.document.close();
    return true;
}
