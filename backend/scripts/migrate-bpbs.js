require("dotenv").config();
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const prisma = require("../src/config/database");
const { normalizePhone } = require("../src/utils/normalize");

const MONTH_ORDER = [
    "JANUARI", "FEBRUARI", "MARET", "APRIL", "MEI", "JUNI",
    "JULI", "AGUSTUS", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER"
];

const KNOWN_BRANDS = [
    "MACBOOK", "APPLE", "LENOVO", "THINKPAD", "ASUS", "ACER", "HP", "COMPAQ",
    "DELL", "MSI", "TOSHIBA", "EPSON", "CANON", "BROTHER", "SAMSUNG", "LG",
    "AXIOO", "ADVAN", "ZYREX", "GIGABYTE", "LOGITECH", "RAZER", "SONY",
    "HUAWEI", "XIAOMI", "REALME", "OPPO", "VIVO", "INFINIX", "FUJITSU",
    "MICROSOFT", "SURFACE", "POWERLOGIC", "PWERLOGIC", "SEAGATE", "WD", "KINGSTON"
];

/**
 * RFC-4180 compliant CSV parser (handles quoted commas, escaped "", multiline fields).
 */
function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    const input = String(text || "").replace(/^\uFEFF/, "");

    for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (inQuotes) {
            if (ch === '"') {
                if (input[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ",") {
            row.push(field);
            field = "";
        } else if (ch === "\r") {
            if (input[i + 1] === "\n") i++;
            row.push(field);
            rows.push(row);
            row = [];
            field = "";
        } else if (ch === "\n") {
            row.push(field);
            rows.push(row);
            row = [];
            field = "";
        } else {
            field += ch;
        }
    }
    if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    return rows;
}

function monthRank(name) {
    const upper = String(name || "").toUpperCase();
    const idx = MONTH_ORDER.findIndex(m => upper.includes(m));
    return idx === -1 ? 99 : idx;
}

function loadRowsFromSource(sourcePath) {
    const abs = path.resolve(sourcePath);
    if (!fs.existsSync(abs)) {
        throw new Error(`Sumber data tidak ditemukan: ${abs}`);
    }
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
        const files = fs.readdirSync(abs)
            .filter(f => f.toLowerCase().endsWith(".csv"))
            .sort((a, b) => monthRank(a) - monthRank(b) || a.localeCompare(b));
        return files.map(f => ({
            sheetName: f.replace(/\.csv$/i, ""),
            rows: parseCsv(fs.readFileSync(path.join(abs, f), "utf8"))
        }));
    }
    if (abs.toLowerCase().endsWith(".csv")) {
        return [{
            sheetName: path.basename(abs, ".csv"),
            rows: parseCsv(fs.readFileSync(abs, "utf8"))
        }];
    }
    if (abs.toLowerCase().endsWith(".xlsx") || abs.toLowerCase().endsWith(".xls")) {
        let XLSX;
        for (const candidate of ["xlsx", path.resolve(__dirname, "../../frontend/node_modules/xlsx")]) {
            try {
                XLSX = require(candidate);
                break;
            } catch (_) {}
        }
        if (!XLSX) {
            throw new Error("Package 'xlsx' tidak tersedia. Gunakan folder CSV (mis. --source=../migrationdatafromgoogleworkspace/services2026).");
        }
        const wb = XLSX.readFile(abs);
        return wb.SheetNames
            .slice()
            .sort((a, b) => monthRank(a) - monthRank(b))
            .map(name => ({
                sheetName: name,
                rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "" })
            }));
    }
    throw new Error(`Format sumber tidak didukung: ${abs}`);
}

function cleanStr(val) {
    return String(val ?? "").replace(/\u0000/g, "").replace(/\s+/g, " ").trim();
}

function normalizePhoneStrict(rawPrimary, rawFallback, customerName) {
    for (const raw of [rawPrimary, rawFallback]) {
        const s = cleanStr(raw);
        if (!s) continue;
        // Take first phone if separated by / or ,
        const firstPart = s.split(/[/,;]+/)[0].trim();
        let digits = firstPart.replace(/\D/g, "");
        if (!digits || digits.length < 7) continue;
        if (digits.startsWith("8")) digits = "0" + digits;
        else if (digits.startsWith("62")) digits = "0" + digits.slice(2);
        else if (!digits.startsWith("0") && digits.length >= 9 && digits.length <= 12) digits = "0" + digits;
        const norm = normalizePhone(digits);
        if (norm && norm.length >= 9) return { phone: norm, missing: false };
    }
    const key = cleanStr(customerName).toUpperCase() || "UNKNOWN";
    const hash = crypto.createHash("sha1").update(key).digest("hex").slice(0, 8).toUpperCase();
    return { phone: `TANPA-HP-${hash}`, missing: true };
}

function parseExcelOrCsvDate(dateVal, timeVal) {
    const raw = cleanStr(dateVal);
    if (!raw) return null;

    let year, month, day;
    // Excel serial number (e.g. 46024)
    if (/^\d{5}(?:\.\d+)?$/.test(raw)) {
        const serial = Math.floor(Number(raw));
        // Excel epoch: 1899-12-30 UTC
        const ms = Date.UTC(1899, 11, 30) + serial * 86400 * 1000;
        const dt = new Date(ms);
        year = dt.getUTCFullYear();
        month = dt.getUTCMonth() + 1;
        day = dt.getUTCDate();
    } else {
        // DD/MM/YYYY or D/M/YYYY or DD-MM-YYYY
        const m = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
        if (!m) return null;
        day = Number(m[1]);
        month = Number(m[2]);
        year = Number(m[3]);
        if (year < 100) year += 2000;
    }

    if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000 || year > 2100) return null;

    let hours = 10;
    let minutes = 0;
    const rawTime = cleanStr(timeVal);
    if (rawTime) {
        if (/^0?\.\d+$/.test(rawTime)) {
            const totalMin = Math.round(Number(rawTime) * 1440);
            hours = Math.floor(totalMin / 60) % 24;
            minutes = totalMin % 60;
        } else {
            const tm = rawTime.match(/^(\d{1,2})[:.](\d{2})/);
            if (tm) {
                hours = Math.min(23, Number(tm[1]));
                minutes = Math.min(59, Number(tm[2]));
            }
        }
    }

    // Store as WIB (UTC+7) -> subtract 7 hours to get exact UTC timestamp
    return new Date(Date.UTC(year, month - 1, day, hours - 7, minutes, 0, 0));
}

function mapJenisPerangkat(rawJenis) {
    const j = cleanStr(rawJenis).toUpperCase();
    if (!j) return "Lainnya";
    if (j.includes("NOTEBOOK") || j.includes("LAPTOP") || j.includes("MACBOOK")) return "Laptop";
    if (j.includes("PRINTER") || j.includes("SCANNER")) return "Printer";
    if (j.includes("CPU") || j === "PC" || j.includes("ALL IN ONE") || j.includes("ALL-IN-ONE") || j === "AIO" || j.includes("DESKTOP")) return "Desktop PC";
    if (j.includes("HP") || j.includes("PHONE") || j.includes("SMARTPHONE") || j.includes("TAB")) return "Smartphone";
    if (j.includes("HDD") || j.includes("SSD") || j.includes("FLASH")) return "Penyimpanan (HDD/SSD)";
    if (j.includes("DVR") || j.includes("CCTV") || j.includes("NVR")) return "DVR / CCTV";
    if (j.includes("PS") || j.includes("XBOX") || j.includes("NINTENDO") || j.includes("KONSOL")) return "Konsol Game";
    return "Lainnya";
}

function extractBrandAndModel(perlengkapan, rawJenis) {
    const text = cleanStr(perlengkapan);
    if (!text) return { merek: "Umum", model: cleanStr(rawJenis) || "Unit Servis" };

    // First segment before comma/period often contains brand + model (e.g. "LENOVO T440. SPEK BLM DICEK")
    const firstSegment = text.split(/[.,;\n]/)[0].trim();
    const upper = text.toUpperCase();
    let merek = "Umum";
    for (const b of KNOWN_BRANDS) {
        const re = new RegExp(`\\b${b}\\b`, "i");
        if (re.test(upper)) {
            merek = b === "PWERLOGIC" ? "POWERLOGIC" : b === "THINKPAD" ? "LENOVO" : b === "MACBOOK" ? "APPLE" : b;
            break;
        }
    }

    let model = firstSegment;
    if (!model || /^SPEK\b/i.test(model) || /^UNIT\b/i.test(model)) {
        model = cleanStr(rawJenis) || "Unit Servis";
    }
    if (model.length > 95) model = model.slice(0, 95).trim();
    return { merek, model };
}

function cleanSerialNumber(rawSn) {
    const sn = cleanStr(rawSn);
    if (!sn) return null;
    const upper = sn.toUpperCase();
    if (["TIDAK ADA", "TERHAPUS", "TERHAPUS,TIDAK ADA", "TIDAK ADA, TIDAK ADA", "-", "N/A", "NONE"].includes(upper)) {
        return null;
    }
    return sn.slice(0, 100);
}

function mapTicketStatus(rawStatus, rawHasil, rawSolusi, rawTeknisi) {
    const st = cleanStr(rawStatus).toUpperCase();
    const hasil = cleanStr(rawHasil).toUpperCase();
    const solusi = cleanStr(rawSolusi).toUpperCase();
    const tek = cleanStr(rawTeknisi).toUpperCase();

    if (hasil.includes("CANCEL") || st.includes("CANCEL") || tek === "CANCEL") return "dibatalkan";
    if (st.includes("DIAMBIL") || st.includes("DIANTAR") || st.includes("DIJEMPUT")) return "diambil";
    if (hasil === "OKE" || hasil === "OK" || hasil.includes("SELESAI")) return "selesai";
    if (solusi && solusi !== "-") return "didiagnosis";
    return "diterima";
}

function extractRecords(sheets) {
    const byBpbs = new Map();
    let rawRowCount = 0;
    let skippedEmpty = 0;
    let mergedDuplicates = 0;
    let suffixedDuplicates = 0;

    for (const { sheetName, rows } of sheets) {
        // Locate header row containing BPBS and NAMA PELANGGAN
        let headerIdx = -1;
        for (let i = 0; i < Math.min(rows.length, 15); i++) {
            const cells = rows[i].map(c => cleanStr(c).toUpperCase());
            if (cells.includes("BPBS") && cells.some(c => c.includes("NAMA PELANGGAN"))) {
                headerIdx = i;
                break;
            }
        }
        if (headerIdx === -1) continue;

        const header = rows[headerIdx].map(c => cleanStr(c).toUpperCase());
        const col = (name) => header.findIndex(h => h === name || h.includes(name));
        const idxBpbs = col("BPBS");
        const idxNama = col("NAMA PELANGGAN");
        const idxAlamat = col("ALAMAT");
        const idxTelp = col("NO TELP");
        const idxTelpFallback = idxTelp > 0 ? idxTelp - 1 : -1;
        const idxWaktu = col("WAKTU");
        const idxJenis = col("JENIS BARANG");
        const idxPerl = col("PERLENGKAPAN");
        const idxSn = col("SERIAL NUMBER");
        const idxKeluhan = col("KELUHAN");
        const idxTglMasuk = col("TGL MASUK");
        const idxHasil = col("HASIL");
        const idxSolusi = col("SOLUSI");
        const idxTglKeluar = col("TGL KELUAR");
        const idxTeknisi = col("TEKNISI");
        const idxStatus = col("STATUS");
        const idxPassword = col("PASSWORD");

        for (let r = headerIdx + 1; r < rows.length; r++) {
            const row = rows[r];
            if (!row || !row.length) continue;

            const bpbs = cleanStr(row[idxBpbs]);
            const nama = cleanStr(row[idxNama]);
            const jenis = cleanStr(row[idxJenis]);
            const keluhan = cleanStr(row[idxKeluhan]);

            // Skip empty/template rows (e.g. pre-dragged BPBS numbers with no customer/device/complaint)
            if (!nama && !jenis && !keluhan) {
                if (bpbs) skippedEmpty++;
                continue;
            }
            if (!bpbs) continue;

            rawRowCount++;
            const entry = {
                sheetName,
                bpbs,
                nama: nama || "Pelanggan Tanpa Nama",
                alamat: cleanStr(row[idxAlamat]) || null,
                rawTelp: row[idxTelp],
                rawTelpFallback: idxTelpFallback >= 0 ? row[idxTelpFallback] : "",
                waktu: row[idxWaktu],
                rawJenis: jenis,
                perlengkapan: cleanStr(row[idxPerl]),
                serialNumber: cleanSerialNumber(row[idxSn]),
                keluhan: keluhan || "Keluhan servis (migrasi BPBS)",
                tglMasuk: parseExcelOrCsvDate(row[idxTglMasuk], row[idxWaktu]),
                hasil: cleanStr(row[idxHasil]),
                solusi: cleanStr(row[idxSolusi]),
                tglKeluar: parseExcelOrCsvDate(row[idxTglKeluar], ""),
                teknisiRaw: cleanStr(row[idxTeknisi]),
                statusRaw: cleanStr(row[idxStatus]),
                password: idxPassword >= 0 ? cleanStr(row[idxPassword]) : ""
            };

            if (!byBpbs.has(bpbs)) {
                byBpbs.set(bpbs, entry);
            } else {
                const prev = byBpbs.get(bpbs);
                const sameCustomer = prev.nama.toUpperCase() === entry.nama.toUpperCase();
                if (sameCustomer) {
                    // Carry-over to later month: merge latest non-empty progress
                    byBpbs.set(bpbs, {
                        ...prev,
                        alamat: entry.alamat || prev.alamat,
                        rawTelp: cleanStr(entry.rawTelp) ? entry.rawTelp : prev.rawTelp,
                        perlengkapan: entry.perlengkapan || prev.perlengkapan,
                        serialNumber: entry.serialNumber || prev.serialNumber,
                        keluhan: entry.keluhan.length > prev.keluhan.length ? entry.keluhan : prev.keluhan,
                        tglMasuk: prev.tglMasuk || entry.tglMasuk,
                        hasil: entry.hasil || prev.hasil,
                        solusi: entry.solusi || prev.solusi,
                        tglKeluar: entry.tglKeluar || prev.tglKeluar,
                        teknisiRaw: entry.teknisiRaw || prev.teknisiRaw,
                        statusRaw: entry.statusRaw || prev.statusRaw,
                        password: entry.password || prev.password
                    });
                    mergedDuplicates++;
                } else {
                    // Different customer/unit sharing same BPBS receipt -> suffix safely
                    let suffix = 2;
                    while (byBpbs.has(`${bpbs}-${suffix}`)) suffix++;
                    entry.bpbs = `${bpbs}-${suffix}`;
                    byBpbs.set(entry.bpbs, entry);
                    suffixedDuplicates++;
                }
            }
        }
    }

    return {
        records: [...byBpbs.values()],
        stats: { rawRowCount, skippedEmpty, mergedDuplicates, suffixedDuplicates }
    };
}

async function cleanScopedDummyServiceData() {
    console.log("🧹 Membersihkan data dummy terkait servis & pelanggan (tanpa menyentuh User/RBAC/Sparepart/Supplier/SOP/Wiki/Presensi/Marketing/Rekrutmen)...");
    const result = await prisma.$transaction(async (tx) => {
        const penggunaan = await tx.penggunaanSparepart.deleteMany({});
        const diagnosis = await tx.diagnosis.deleteMany({});
        const logs = await tx.logPerbaikan.deleteMany({});
        const invoices = await tx.invoice.deleteMany({});
        const loanerRecords = await tx.loanerRecord.deleteMany({});
        const loanerReset = await tx.loanerDevice.updateMany({
            where: { status: "dipinjam" },
            data: { status: "tersedia" }
        });
        const registrations = await tx.customerRegistration.deleteMany({});
        const tickets = await tx.tiketServis.deleteMany({});
        const devices = await tx.perangkat.deleteMany({});
        const customers = await tx.customer.deleteMany({});
        return {
            penggunaan: penggunaan.count,
            diagnosis: diagnosis.count,
            logs: logs.count,
            invoices: invoices.count,
            loanerRecords: loanerRecords.count,
            loanerReset: loanerReset.count,
            registrations: registrations.count,
            tickets: tickets.count,
            devices: devices.count,
            customers: customers.count
        };
    });
    console.log("✅ Pembersihan selesai:", result);
    return result;
}

function buildTechnicianMatcher(users) {
    const entries = users.map(u => ({
        id: u.id,
        nama: u.nama,
        firstWord: cleanStr(u.nama).split(" ")[0].toUpperCase(),
        upper: cleanStr(u.nama).toUpperCase()
    }));
    return (rawTeknisi) => {
        const clean = cleanStr(rawTeknisi).toUpperCase();
        if (!clean || clean === "CANCEL" || clean === "-") return null;
        const tokens = clean.split(/[+,/&]+/).map(t => t.trim()).filter(Boolean);
        for (const token of tokens) {
            const exact = entries.find(e => e.firstWord === token || e.upper.includes(token));
            if (exact) return exact.id;
        }
        return null;
    };
}

async function runBpbsMigration(sheets, { apply = false, cleanDummy = false } = {}) {
    const orderedSheets = [...sheets].sort((a, b) => monthRank(a.sheetName) - monthRank(b.sheetName) || String(a.sheetName || "").localeCompare(String(b.sheetName || "")));
    const { records, stats } = extractRecords(orderedSheets);

    const statusCounts = {};
    const jenisCounts = {};
    const uniqueCustomers = new Set();
    let missingPhoneCount = 0;
    let maxBpbsNum = 0;
    let minBpbsNum = Infinity;

    for (const rec of records) {
        const status = mapTicketStatus(rec.statusRaw, rec.hasil, rec.solusi, rec.teknisiRaw);
        const jenis = mapJenisPerangkat(rec.rawJenis);
        const { phone, missing } = normalizePhoneStrict(rec.rawTelp, rec.rawTelpFallback, rec.nama);
        if (missing) missingPhoneCount++;
        uniqueCustomers.add(phone);
        statusCounts[status] = (statusCounts[status] || 0) + 1;
        jenisCounts[jenis] = (jenisCounts[jenis] || 0) + 1;
        const m = rec.bpbs.match(/^(\d+)/);
        if (m) {
            const n = Number(m[1]);
            if (n > maxBpbsNum) maxBpbsNum = n;
            if (n < minBpbsNum) minBpbsNum = n;
        }
    }

    const preview = {
        sheetsLoaded: orderedSheets.length,
        validTicketsToImport: records.length,
        uniqueCustomersEstimate: uniqueCustomers.size,
        missingPhoneRows: missingPhoneCount,
        bpbsRange: maxBpbsNum > 0 ? `${minBpbsNum} .. ${maxBpbsNum}` : "-",
        nextTicketAfterImport: maxBpbsNum > 0 ? String(maxBpbsNum + 1) : "215262",
        ...stats,
        statusCounts,
        jenisCounts
    };

    if (!apply) {
        return { mode: "dry-run", preview, cleanup: null, imported: null };
    }

    let cleanup = null;
    if (cleanDummy) {
        cleanup = await cleanScopedDummyServiceData();
    }

    const users = await prisma.user.findMany({ select: { id: true, nama: true } });
    const matchTechnician = buildTechnicianMatcher(users);

    const existingTickets = new Set(
        (await prisma.tiketServis.findMany({ select: { nomor_tiket: true } })).map(t => t.nomor_tiket)
    );
    const customerCache = new Map();
    for (const c of await prisma.customer.findMany({ select: { id: true, nomor_telepon: true, nama: true } })) {
        customerCache.set(c.nomor_telepon, c.id);
    }

    let createdCustomers = 0;
    let createdDevices = 0;
    let createdTickets = 0;
    let createdDiagnoses = 0;
    let skippedExisting = 0;
    let matchedTechCount = 0;

    for (const rec of records) {
        if (existingTickets.has(rec.bpbs)) {
            skippedExisting++;
            continue;
        }

        const { phone } = normalizePhoneStrict(rec.rawTelp, rec.rawTelpFallback, rec.nama);
        let customerId = customerCache.get(phone);
        if (!customerId) {
            const created = await prisma.customer.create({
                data: {
                    nama: rec.nama.slice(0, 190),
                    nomor_telepon: phone,
                    alamat: rec.alamat ? rec.alamat.slice(0, 250) : null,
                    catatan_khusus: "Migrasi historis BPBS"
                }
            });
            customerId = created.id;
            customerCache.set(phone, customerId);
            createdCustomers++;
        }

        const jenis = mapJenisPerangkat(rec.rawJenis);
        const { merek, model } = extractBrandAndModel(rec.perlengkapan, rec.rawJenis);

        let perangkat = null;
        if (rec.serialNumber) {
            perangkat = await prisma.perangkat.findFirst({
                where: { customer_id: customerId, serial_number: rec.serialNumber }
            });
        }
        if (!perangkat) {
            perangkat = await prisma.perangkat.findFirst({
                where: { customer_id: customerId, jenis_perangkat: jenis, merek, model }
            });
        }
        if (!perangkat) {
            perangkat = await prisma.perangkat.create({
                data: {
                    customer_id: customerId,
                    jenis_perangkat: jenis,
                    merek,
                    model,
                    serial_number: rec.serialNumber
                }
            });
            createdDevices++;
        }

        const status = mapTicketStatus(rec.statusRaw, rec.hasil, rec.solusi, rec.teknisiRaw);
        const teknisiId = matchTechnician(rec.teknisiRaw);
        if (teknisiId) matchedTechCount++;

        const createdAt = rec.tglMasuk || new Date();
        const completedAt = (status === "selesai" || status === "diambil") ? (rec.tglKeluar || createdAt) : null;
        const tglDiambil = status === "diambil" ? (rec.tglKeluar || createdAt) : null;

        const tiket = await prisma.tiketServis.create({
            data: {
                nomor_tiket: rec.bpbs,
                perangkat_id: perangkat.id,
                teknisi_id: teknisiId,
                keluhan: rec.keluhan,
                kelengkapan: rec.perlengkapan || null,
                status,
                created_at: createdAt,
                completed_at: completedAt,
                tgl_diambil: tglDiambil,
                tipe_kunci: rec.password ? "Password" : "Tidak Ada",
                password_perangkat: rec.password || null,
                alasan_batal: status === "dibatalkan" ? (rec.solusi || "Dibatalkan (migrasi BPBS)").slice(0, 250) : null
            }
        });
        existingTickets.add(rec.bpbs);
        createdTickets++;

        if (rec.solusi && rec.solusi.toUpperCase() !== "CANCEL") {
            await prisma.diagnosis.create({
                data: {
                    tiket_id: tiket.id,
                    masalah: rec.keluhan,
                    solusi: rec.solusi,
                    estimasi_biaya: 0,
                    created_at: completedAt || createdAt
                }
            });
            createdDiagnoses++;
        }
    }

    return {
        mode: "apply",
        preview,
        cleanup,
        imported: {
            createdCustomers,
            createdDevices,
            createdTickets,
            createdDiagnoses,
            matchedTechCount,
            skippedExisting
        }
    };
}

async function main() {
    const args = process.argv.slice(2);
    const apply = args.includes("--apply");
    const cleanDummy = args.includes("--clean-dummy");
    const sourceArg = args.find(a => a.startsWith("--source="))?.slice("--source=".length)
        || args.find(a => a.startsWith("--file="))?.slice("--file=".length)
        || path.resolve(__dirname, "../../migrationdatafromgoogleworkspace/services2026");

    console.log(`📂 Membaca sumber migrasi: ${sourceArg}`);
    console.log(`🛡️  Mode: ${apply ? "APPLY (MENULIS KE DATABASE)" : "DRY-RUN (SIMULASI, TANPA PERUBAHAN DB)"}`);
    if (cleanDummy) console.log("⚠️  Flag --clean-dummy aktif (hanya membersihkan data servis/pelanggan terkait).");

    const sheets = loadRowsFromSource(sourceArg);
    const result = await runBpbsMigration(sheets, { apply, cleanDummy });

    console.log("\n📊 RINGKASAN PARSING MIGRASI BPBS:");
    console.log(result.preview);

    if (!apply) {
        console.log("\n✅ Dry-run selesai. Tidak ada data yang ditulis ke database.");
        console.log("   Untuk menjalankan impor nyata: node scripts/migrate-bpbs.js --apply");
        console.log("   Untuk bersihkan dummy servis lalu impor: node scripts/migrate-bpbs.js --clean-dummy --apply");
        return;
    }

    console.log("\n🎉 MIGRASI BPBS SELESAI:");
    console.log(result.imported);
}

if (require.main === module) {
    main()
        .catch(err => {
            console.error("❌ Migrasi gagal:", err);
            process.exitCode = 1;
        })
        .finally(() => prisma.$disconnect());
}

module.exports = {
    parseCsv,
    monthRank,
    normalizePhoneStrict,
    parseExcelOrCsvDate,
    mapJenisPerangkat,
    extractBrandAndModel,
    mapTicketStatus,
    extractRecords,
    cleanScopedDummyServiceData,
    runBpbsMigration
};
