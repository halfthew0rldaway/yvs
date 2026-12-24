const prisma = require("../config/database");
const { toWhatsAppPhone } = require("../utils/normalize");

/**
 * Pluggable WhatsApp Automation Gateway for Yangversa Computer / KomputerAwet.
 * Supports:
 *  - WA_PROVIDER=fonnte  (https://api.fonnte.com/send, Authorization: <WA_API_TOKEN>)
 *  - WA_PROVIDER=wablas  (<WA_API_URL>/api/send-message, Authorization: <WA_API_TOKEN>)
 *  - WA_PROVIDER=webhook (Custom POST <WA_API_URL>, x-api-key: <WA_API_TOKEN>)
 *  - Unconfigured / disabled -> Safe "simulasi" mode + returns wa.me fallback URL (zero crashes)
 */

function getGatewayConfig() {
    const provider = String(process.env.WA_PROVIDER || "disabled").trim().toLowerCase();
    const token = String(process.env.WA_API_TOKEN || "").trim();
    const url = String(process.env.WA_API_URL || "").trim();
    const isLive = ["fonnte", "wablas", "webhook"].includes(provider) && Boolean(token);
    return {
        provider: isLive ? provider : "simulasi",
        isLive,
        hasToken: Boolean(token),
        url: provider === "fonnte" ? (url || "https://api.fonnte.com/send") : url,
    };
}

function buildWaMeUrl(phone, message) {
    const target = toWhatsAppPhone(phone);
    if (!target) return null;
    return `https://wa.me/${target}?text=${encodeURIComponent(message || "")}`;
}

async function dispatchWhatsApp({ phone, nama = null, eventType = "manual", message, entityType = null, entityId = null }) {
    const target = toWhatsAppPhone(phone);
    const cleanMsg = String(message || "").trim();
    if (!target || !cleanMsg) {
        return { ok: false, status: "gagal", reason: "Nomor tujuan atau isi pesan tidak valid", waMeUrl: null };
    }

    const cfg = getGatewayConfig();
    const waMeUrl = buildWaMeUrl(target, cleanMsg);

    let status = "simulasi";
    let responseInfo = "Mode simulasi aktif (WA_PROVIDER/WA_API_TOKEN belum diisi di server). Gunakan tombol fallback wa.me.";

    if (cfg.isLive) {
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 8000);
            let res;
            if (cfg.provider === "fonnte") {
                res = await fetch(cfg.url, {
                    method: "POST",
                    headers: {
                        Authorization: process.env.WA_API_TOKEN,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({ target, message: cleanMsg, countryCode: "62" }),
                    signal: controller.signal,
                });
            } else if (cfg.provider === "wablas") {
                res = await fetch(cfg.url || "https://pati.wablas.com/api/send-message", {
                    method: "POST",
                    headers: {
                        Authorization: process.env.WA_API_TOKEN,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({ phone: target, message: cleanMsg }),
                    signal: controller.signal,
                });
            } else {
                res = await fetch(cfg.url, {
                    method: "POST",
                    headers: {
                        "x-api-key": process.env.WA_API_TOKEN,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({ phone: target, nama, event_type: eventType, message: cleanMsg, entity_type: entityType, entity_id: entityId }),
                    signal: controller.signal,
                });
            }
            clearTimeout(timeout);
            const rawText = await res.text().catch(() => "");
            if (res.ok) {
                status = "terkirim";
                responseInfo = `HTTP ${res.status} (${rawText.slice(0, 140)})`;
            } else {
                status = "gagal";
                responseInfo = `HTTP ${res.status}: ${rawText.slice(0, 140)}`;
            }
        } catch (err) {
            status = "gagal";
            responseInfo = `Network error: ${err.message}`.slice(0, 200);
        }
    }

    const log = await prisma.whatsappLog.create({
        data: {
            tujuan_telepon: target,
            tujuan_nama: nama ? String(nama).trim().slice(0, 150) : null,
            event_type: String(eventType || "manual").slice(0, 60),
            pesan: cleanMsg,
            provider: cfg.provider,
            status,
            response_info: responseInfo,
            entity_type: entityType ? String(entityType).slice(0, 40) : null,
            entity_id: entityId ? Number(entityId) : null,
        },
    }).catch(() => null);

    return {
        ok: status === "terkirim" || status === "simulasi",
        status,
        provider: cfg.provider,
        responseInfo,
        waMeUrl,
        log,
    };
}

module.exports = { getGatewayConfig, buildWaMeUrl, dispatchWhatsApp };
