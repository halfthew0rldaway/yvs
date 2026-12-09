#!/usr/bin/env node
/**
 * Smart QC backfill for completed/picked-up tickets (selesai / diambil).
 * Marks all category-appropriate QC items as OK (true) EXCEPT subsystems that were
 * explicitly reported broken in diagnosis/logs and NOT included in the customer's ACC.
 *
 * Usage:
 *   node scripts/backfill-qc-2026.js --dry-run
 *   node scripts/backfill-qc-2026.js --apply [--force]
 */

require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const prisma = require("../src/config/database");

function getDeviceCategory(jenisPerangkat) {
    if (!jenisPerangkat || typeof jenisPerangkat !== "string") return "laptop";
    const j = jenisPerangkat.toLowerCase().trim();
    if (j.includes("printer") || j.includes("scanner") || j.includes("cetak") || j.includes("plotter") || j.includes("pos") || j.includes("inkjet") || j.includes("laserjet")) return "printer";
    if (j.includes("dvr") || j.includes("nvr") || j.includes("xvr") || j.includes("cctv")) return "dvr";
    if (j.includes("desktop") || j.includes("pc") || j.includes("komputer") || j.includes("tower") || j.includes("all-in-one") || j.includes("aio") || j.includes("rakitan") || j === "cpu") return "pc";
    if (j.includes("laptop") || j.includes("notebook") || j.includes("ultrabook") || j.includes("macbook")) return "laptop";
    if (j.includes("smartphone") || j.includes("hp") || j.includes("handphone") || j.includes("tablet") || j.includes("ipad") || j.includes("tab") || j.includes("android") || j.includes("iphone")) return "smartphone";
    if (j.includes("hdd") || j.includes("ssd") || j.includes("harddisk") || j.includes("flashdisk") || j.includes("penyimpanan") || j.includes("external") || j.includes("eksternal") || j.includes("mouse") || j.includes("keyboard") || j.includes("headset") || j.includes("periferal")) return "storage_peripheral";
    if (j.includes("konsol") || j.includes("console") || j.includes("ps4") || j.includes("ps5") || j.includes("playstation") || j.includes("nintendo") || j.includes("xbox") || j.includes("switch")) return "console";
    return "other";
}

const QC_KEYS_BY_CATEGORY = {
    laptop: [
        { key: "usb", label: "Port USB" },
        { key: "type_c", label: "Port Type-C" },
        { key: "hdmi", label: "Port HDMI" },
        { key: "keyboard", label: "Keyboard" },
        { key: "touchpad", label: "Touchpad" },
        { key: "layar", label: "Layar / LCD" },
        { key: "webcam", label: "Webcam Kamera" },
        { key: "mic", label: "Mikrofon (Mic)" },
        { key: "speaker", label: "Speaker Audio" },
        { key: "audio_jack", label: "Audio Jack 3.5mm" },
        { key: "wifi_bt", label: "WiFi & Bluetooth" },
        { key: "baterai", label: "Baterai & Charging" },
        { key: "ram", label: "Kapasitas RAM" },
        { key: "storage", label: "SSD / Storage" },
        { key: "fan_thermal", label: "Fan & Suhu Kerja" },
        { key: "clean_wow", label: "Pembersihan WOW Service" },
        { key: "accessories_handover", label: "Verifikasi Kelengkapan" }
    ],
    printer: [
        { key: "print_result", label: "Hasil Cetak Sempurna" },
        { key: "printhead", label: "Printhead & Nozzle Bersih" },
        { key: "mekanik_roller", label: "Mekanik Penarik Kertas" },
        { key: "inkpad_waste", label: "Inkpad & Jalur Selang Tinta" },
        { key: "eeprom_counter", label: "Status Counter & Lampu Indikator" },
        { key: "clean_wow", label: "Pembersihan WOW Service" },
        { key: "accessories_handover", label: "Verifikasi Kelengkapan" }
    ],
    pc: [
        { key: "cpu_fan", label: "Pendingin CPU & Bracket Kokoh" },
        { key: "vga_display", label: "Output Display VGA Prima" },
        { key: "storage_os", label: "Booting SSD & Kestabilan OS" },
        { key: "front_back_io", label: "Port Front & Back Panel" },
        { key: "os_benchmark", label: "Lolos Uji Beban Benchmark" },
        { key: "clean_wow", label: "Pembersihan WOW Service" },
        { key: "accessories_handover", label: "Verifikasi Kelengkapan" }
    ],
    smartphone: [
        { key: "touchscreen_lcd", label: "Layar & Respon Sentuh" },
        { key: "baterai_charging", label: "Pengisian Daya & Baterai" },
        { key: "audio_mic", label: "Speaker, Earpiece & Mic" },
        { key: "kamera_sinyal", label: "Kamera & Sinyal Jaringan" },
        { key: "clean_wow", label: "Pembersihan WOW Service" },
        { key: "accessories_handover", label: "Verifikasi Kelengkapan" }
    ],
    storage_peripheral: [
        { key: "smart_health", label: "S.M.A.R.T Health Bebas Bad Sector" },
        { key: "read_write_speed", label: "Kecepatan Transfer Data Normal" },
        { key: "port_konektor", label: "Soket Port Presisi & Kokoh" },
        { key: "clean_wow", label: "Pembersihan WOW Service" },
        { key: "accessories_handover", label: "Verifikasi Kelengkapan" }
    ],
    console: [
        { key: "display_hdmi", label: "Output Gambar HDMI" },
        { key: "thermal_fan", label: "Suhu Adem & Kipas Hening" },
        { key: "controller_sync", label: "Pairing Stik & Port USB" },
        { key: "game_testing", label: "Uji Coba Game 30 Menit" },
        { key: "clean_wow", label: "Pembersihan WOW Service" },
        { key: "accessories_handover", label: "Verifikasi Kelengkapan" }
    ],
    dvr: [
        { key: "power_adaptor", label: "Daya & Adaptor 12V Stabil" },
        { key: "hdd_recording", label: "HDD Terdeteksi & Merekam" },
        { key: "display_hdmi_vga", label: "Output HDMI/VGA & Channel" },
        { key: "clean_wow", label: "Pembersihan WOW Service" },
        { key: "accessories_handover", label: "Verifikasi Kelengkapan" }
    ],
    other: [
        { key: "power_supply", label: "Daya Hidup & Voltase Stabil" },
        { key: "fungsi_utama", label: "Fungsi Utama Bekerja Prima" },
        { key: "clean_wow", label: "Pembersihan WOW Service" },
        { key: "accessories_handover", label: "Verifikasi Kelengkapan" }
    ]
};

// Subsystem issue detectors vs repair/ACC keyword matchers
const SUBSYSTEM_RULES = {
    wifi_bt: {
        issue: /\b(?:wifi|wi-fi|bluetooth|wireless)\b[^.\n,;]{0,45}\b(?:error|rusak|mati|tidak\s+(?:detect|terdeteksi|connect|konek|bisa|fungsi|nyala)|bermasalah|silang|lemah|putus)\b/i,
        fixed: /\b(?:ganti|service|perbaikan|pasang|install|driver|bongkar|repair)\b[^.\n,;]{0,35}\b(?:wifi|wi-fi|bluetooth|wireless|card\s*wifi|dongle)\b|\b(?:wifi|wi-fi)\b[^.\n,;]{0,25}\b(?:normal|ok|oke|sudah\s+bisa|terdeteksi)\b/i
    },
    keyboard: {
        issue: /\bkeyboard\b[^.\n,;]{0,45}\b(?:error|rusak|mati|neken|mengetik\s+sendiri|tidak\s+(?:fungsi|bisa|normal)|beberapa\s+tombol|sebagian\s+tombol|macet)\b/i,
        fixed: /\b(?:ganti|pasang|service|perbaikan)\b[^.\n,;]{0,35}\bkeyboard\b/i
    },
    touchpad: {
        issue: /\btouchpad\b[^.\n,;]{0,45}\b(?:error|rusak|mati|tidak\s+(?:fungsi|bisa|normal|gerak)|macet|klik)\b/i,
        fixed: /\b(?:ganti|service|perbaikan|install)\b[^.\n,;]{0,35}\btouchpad\b/i
    },
    layar: {
        issue: /\b(?:layar|lcd|display|screen)\b[^.\n,;]{0,45}\b(?:bergaris|pecah|retak|blank|gelap|flicker|dead\s*pixel|whitespot|spot|rusak|jamur|bercak)\b/i,
        fixed: /\b(?:ganti|pasang|service|perbaikan)\b[^.\n,;]{0,35}\b(?:layar|lcd|panel|screen|fleksibel\s*lcd)\b/i
    },
    webcam: {
        issue: /\b(?:webcam|kamera|camera)\b[^.\n,;]{0,45}\b(?:error|rusak|mati|tidak\s+(?:detect|terdeteksi|bisa|fungsi|normal)|buram|gelap)\b/i,
        fixed: /\b(?:ganti|service|perbaikan|pasang)\b[^.\n,;]{0,35}\b(?:webcam|kamera|camera)\b/i
    },
    mic: {
        issue: /\b(?:mic|mikrofon|microphone)\b[^.\n,;]{0,45}\b(?:error|rusak|mati|tidak\s+(?:detect|bisa|fungsi|normal)|kecil|kresek)\b/i,
        fixed: /\b(?:ganti|service|perbaikan)\b[^.\n,;]{0,35}\b(?:mic|mikrofon|microphone)\b/i
    },
    speaker: {
        issue: /\b(?:speaker|audio|suara)\b[^.\n,;]{0,45}\b(?:sember|pecah|mati|rusak|tidak\s+(?:keluar|bunyi|fungsi|bisa)|kiri\s+mati|kanan\s+mati|kresek)\b/i,
        fixed: /\b(?:ganti|service|perbaikan|pasang)\b[^.\n,;]{0,35}\b(?:speaker|audio)\b/i
    },
    audio_jack: {
        issue: /\b(?:audio\s*jack|jack\s*audio|port\s*audio|headset)\b[^.\n,;]{0,45}\b(?:rusak|mati|tidak\s+(?:detect|fungsi|bisa)|longgar)\b/i,
        fixed: /\b(?:ganti|service|perbaikan)\b[^.\n,;]{0,35}\b(?:audio\s*jack|jack\s*audio|port\s*audio)\b/i
    },
    baterai: {
        issue: /\b(?:baterai|batery|battery|batre|haterai)\b[^.\n,;]{0,50}\b(?:drop|rusak|soak|kembung|mati|0%|tidak\s+(?:mengisi|ngisi|ngecas|detect|tahan)|health\s*[:=]?\s*(?:[0-2]?\d)%)\b/i,
        fixed: /\b(?:ganti|pasang|beli|order)\b[^.\n,;]{0,35}\b(?:baterai|batery|battery|batre)\b/i
    },
    usb: {
        issue: /\b(?:port\s*usb|usb\s*port|usb)\b[^.\n,;]{0,40}\b(?:rusak|mati|tidak\s+(?:fungsi|bisa|detect)|patah|longgar)\b/i,
        fixed: /\b(?:ganti|service|perbaikan)\b[^.\n,;]{0,35}\b(?:port\s*usb|usb)\b/i
    },
    hdmi: {
        issue: /\b(?:port\s*hdmi|hdmi)\b[^.\n,;]{0,40}\b(?:rusak|mati|tidak\s+(?:fungsi|bisa|tampil)|patah)\b/i,
        fixed: /\b(?:ganti|service|perbaikan)\b[^.\n,;]{0,35}\bhdmi\b/i
    },
    front_back_io: {
        issue: /\b(?:port\s*usb|port\s*lan|pcie\s*lan|front\s*panel)\b[^.\n,;]{0,40}\b(?:rusak|mati|tidak\s+(?:fungsi|bisa|detect))\b/i,
        fixed: /\b(?:ganti|service|perbaikan|pasang)\b[^.\n,;]{0,35}\b(?:port\s*usb|lan|pcie|front\s*panel)\b/i
    }
};

function extractAccSection(fullText) {
    const accMatch = /\bacc\b[\s\S]*$/i.exec(fullText);
    return accMatch ? accMatch[0] : "";
}

function buildSmartQc(ticket) {
    const category = getDeviceCategory(ticket.perangkat?.jenis_perangkat);
    const items = QC_KEYS_BY_CATEGORY[category] || QC_KEYS_BY_CATEGORY.laptop;

    const fullText = [
        ticket.diagnosis?.masalah || "",
        ticket.diagnosis?.solusi || "",
        ...(ticket.log_perbaikan || []).map(l => l.catatan || "")
    ].join("\n");

    const accSection = extractAccSection(fullText);
    const hasExplicitAcc = Boolean(accSection);

    const qc = {};
    const skippedItems = [];

    for (const item of items) {
        const rule = SUBSYSTEM_RULES[item.key];
        let passed = true;

        if (rule && fullText && rule.issue.test(fullText)) {
            // Was this issue explicitly repaired in the ACC section (or repaired generally when no separate ACC section exists)?
            const repairedInAcc = hasExplicitAcc ? rule.fixed.test(accSection) : rule.fixed.test(fullText);
            if (!repairedInAcc) {
                passed = false;
                skippedItems.push(item.label);
            }
        }

        qc[item.key] = passed;
    }

    qc.passed_qc = true;
    qc.qc_by = "Migrasi 2026 (Auto-QC)";
    qc.qc_at = (ticket.completed_at || ticket.tgl_diambil || ticket.created_at || new Date()).toISOString();
    qc.catatan_qc = skippedItems.length > 0
        ? `Lulus QC untuk perbaikan yang di-ACC. Catatan bawaan / tidak di-ACC pelanggan: ${skippedItems.join(", ")}.`
        : "Lulus QC seluruh komponen sesuai standar layanan (sinkronisasi data servis 2026).";

    return { qc, skippedItems, category };
}

async function main() {
    const args = process.argv.slice(2);
    const apply = args.includes("--apply");
    const force = args.includes("--force");

    console.log(`[QC-BACKFILL] Mode: ${apply ? "APPLY (WRITE TO DB)" : "DRY-RUN"} | Force: ${force}`);

    const tickets = await prisma.tiketServis.findMany({
        where: { status: { in: ["selesai", "diambil"] } },
        select: {
            id: true,
            nomor_tiket: true,
            status: true,
            checklist_qc: true,
            created_at: true,
            completed_at: true,
            tgl_diambil: true,
            perangkat: { select: { jenis_perangkat: true, merek: true, model: true } },
            diagnosis: { select: { masalah: true, solusi: true } },
            log_perbaikan: { select: { catatan: true } }
        }
    });

    let skippedExisting = 0;
    let totalUpdated = 0;
    let allOkCount = 0;
    let partialUnaccdCount = 0;
    const partialSamples = [];

    for (const t of tickets) {
        if (!force && t.checklist_qc && t.checklist_qc.passed_qc) {
            skippedExisting++;
            continue;
        }

        const { qc, skippedItems } = buildSmartQc(t);
        if (skippedItems.length > 0) {
            partialUnaccdCount++;
            if (partialSamples.length < 6) {
                partialSamples.push({
                    bpbs: t.nomor_tiket,
                    device: `${t.perangkat?.jenis_perangkat || ""} ${t.perangkat?.merek || ""} ${t.perangkat?.model || ""}`.trim(),
                    skippedItems
                });
            }
        } else {
            allOkCount++;
        }

        if (apply) {
            await prisma.tiketServis.update({
                where: { id: t.id },
                data: { checklist_qc: qc }
            });
        }
        totalUpdated++;
    }

    console.log("\n=== RINGKASAN QC BACKFILL (selesai / diambil) ===");
    console.log(`Total tiket selesai/diambil : ${tickets.length}`);
    console.log(`Sudah punya QC (dilewati)   : ${skippedExisting}`);
    console.log(`${apply ? "Diperbarui" : "Akan diperbarui"}             : ${totalUpdated}`);
    console.log(`  - Semua poin QC OK        : ${allOkCount}`);
    console.log(`  - Ada pengecualian non-ACC: ${partialUnaccdCount}`);

    if (partialSamples.length > 0) {
        console.log("\n=== CONTOH PENGECUALIAN NON-ACC ===");
        for (const s of partialSamples) {
            console.log(`  - BPBS ${s.bpbs} (${s.device}): tidak dicentang -> ${s.skippedItems.join(", ")}`);
        }
    }

    await prisma.$disconnect();
}

main().catch(async (err) => {
    console.error("[QC-BACKFILL] Error:", err);
    await prisma.$disconnect().catch(() => {});
    process.exit(1);
});
