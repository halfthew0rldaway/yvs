const prisma = require("../config/database");
const { getGatewayConfig, dispatchWhatsApp } = require("../services/whatsappGateway.service");

const MESSAGE_TEMPLATES = [
    {
        id: "tiket_masuk",
        label: "Konfirmasi Tiket Masuk & Link Tracking",
        body: "Halo Kak {{nama}}, perangkat Anda telah kami terima di Yangversa Computer (No. Tiket: {{kode}}). Pantau progres servis kapan saja di: https://staging.101.32.127.55.sslip.io/tracking",
    },
    {
        id: "estimasi_acc",
        label: "Konfirmasi Estimasi Biaya (ACC)",
        body: "Halo Kak {{nama}}, hasil pengecekan unit tiket #{{kode}} sudah selesai. Mohon konfirmasi persetujuan (ACC) estimasi pengerjaan melalui portal tracking atau balas pesan ini ya.",
    },
    {
        id: "unit_selesai",
        label: "Unit Selesai & Siap Diambil",
        body: "Kabar baik Kak {{nama}}! Perbaikan unit tiket #{{kode}} sudah selesai & lolos QC 8 Titik Yangversa Computer. Unit sudah bisa diambil di Workshop Pekayon.",
    },
    {
        id: "recall_crm",
        label: "Pengingat Perawatan Berkala (6–12 Bulan)",
        body: "Halo Kak {{nama}}, sudah lebih dari 6 bulan sejak perawatan terakhir perangkat Anda di Yangversa Computer. Yuk jadwalkan deep cleaning & ganti pasta thermal agar unit tetap dingin dan awet!",
    },
    {
        id: "rekrutmen_undangan",
        label: "Undangan Wawancara / Trial Rekrutmen",
        body: "Halo Kak {{nama}}, terima kasih telah melamar di KomputerAwet / Yangversa Computer (ID: {{kode}}). Kami mengundang Anda untuk tahap Wawancara / Trial di Workshop Pekayon. Mohon konfirmasi kehadirannya ya.",
    },
];

async function getStatus(req, res) {
    try {
        const config = getGatewayConfig();
        const [total, terkirim, gagal, simulasi] = await Promise.all([
            prisma.whatsappLog.count().catch(() => 0),
            prisma.whatsappLog.count({ where: { status: "terkirim" } }).catch(() => 0),
            prisma.whatsappLog.count({ where: { status: "gagal" } }).catch(() => 0),
            prisma.whatsappLog.count({ where: { status: "simulasi" } }).catch(() => 0),
        ]);
        return res.json({
            gateway: config,
            stats: { total, terkirim, gagal, simulasi },
            templates: MESSAGE_TEMPLATES,
        });
    } catch (error) {
        return res.status(500).json({ message: "Gagal memuat status WhatsApp Gateway", error: error.message });
    }
}

async function listLogs(req, res) {
    try {
        const rows = await prisma.whatsappLog.findMany({
            orderBy: { created_at: "desc" },
            take: 100,
        });
        return res.json(rows);
    } catch (error) {
        return res.status(500).json({ message: "Gagal memuat log pengiriman WhatsApp", error: error.message });
    }
}

async function sendManual(req, res) {
    try {
        const { phone, nama, event_type = "manual", message, entity_type = null, entity_id = null } = req.body || {};
        if (!phone || !String(message || "").trim()) {
            return res.status(400).json({ message: "Nomor WhatsApp tujuan dan isi pesan wajib diisi" });
        }
        const result = await dispatchWhatsApp({
            phone,
            nama,
            eventType: event_type,
            message,
            entityType: entity_type,
            entityId: entity_id,
        });
        return res.status(result.ok ? 200 : 502).json({
            message: result.status === "terkirim"
                ? "Pesan WhatsApp berhasil dikirim otomatis!"
                : result.status === "simulasi"
                ? "Gateway dalam mode simulasi (belum ada API token). Log tercatat & link wa.me siap dibuka."
                : `Pengiriman gagal: ${result.responseInfo}`,
            data: result,
        });
    } catch (error) {
        return res.status(500).json({ message: "Gagal mengirim pesan WhatsApp", error: error.message });
    }
}

module.exports = { getStatus, listLogs, sendManual };
