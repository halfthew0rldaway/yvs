#!/usr/bin/env node
/**
 * Enrich migrated 2026 BPBS tickets with cell comments (Diagnosis + LogPerbaikan)
 * and exact status from cell background color legend in SERVICE 2026.xlsx.
 *
 * Usage:
 *   # 1. Extract Excel comments & status colors to zero-dep JSON (run locally where xlsx is available):
 *   node scripts/enrich-bpbs-2026.js --export-json=../migrationfromoldmethod/bpbs-2026-enrichment.json
 *
 *   # 2. Preview against DB (works inside staging Docker container without xlsx):
 *   node scripts/enrich-bpbs-2026.js --dry-run --json=/tmp/bpbs-2026-enrichment.json
 *
 *   # 3. Apply enrichment to DB (idempotent):
 *   node scripts/enrich-bpbs-2026.js --apply --json=/tmp/bpbs-2026-enrichment.json
 */

require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const path = require("path");
const fs = require("fs");

function loadXlsx() {
    for (const candidate of ["xlsx", path.resolve(__dirname, "../../frontend/node_modules/xlsx")]) {
        try {
            return require(candidate);
        } catch (_) {}
    }
    throw new Error("Package 'xlsx' tidak tersedia. Pastikan dependencies frontend/backend sudah terpasang.");
}

// Color legend from SERVICE 2026.xlsx Rows 1-5 (RGB hex, uppercase, stripped of alpha if 8-char)
const COLOR_STATUS_MAP = {
    "00FFFF": { status: "diambil", label: "DIAMBIL" },
    "00FF00": { status: "selesai", label: "SELESAI DAN SUDAH DIKABARKAN KE USER" },
    "FF0000": { status: "dalam_perbaikan", label: "KONFIRMASI ACC" },
    "FFFF00": { status: "menunggu_persetujuan", label: "PENAWARAN SUDAH DIKIRIM, BLM ACC" },
    "1155CC": { status: "menunggu_persetujuan", label: "PENDING, BLM ACC DAN BLM CANCEL" },
    "A4C2F4": { status: "didiagnosis", label: "SUDAH ADA PENGECEKKAN BLM DIBUAT PENAWARAN" },
    "6D9EEB": { status: "didiagnosis", label: "SUDAH ADA PENGECEKKAN BLM DIBUAT PENAWARAN" },
    "FF9900": { status: "didiagnosis", label: "KONSEP PENAWARAN BLM REVISI" },
    "FF00FF": { status: "dibatalkan", label: "CANCEL SUDAH INFO USER" },
    "D5A6BD": { status: "dibatalkan", label: "CANCEL BELUM INFO USER" }
};

function normalizeRgb(raw) {
    if (!raw || typeof raw !== "string") return "";
    const cleaned = raw.trim().toUpperCase().replace(/^#/, "");
    return cleaned.length === 8 ? cleaned.slice(2) : cleaned;
}

function excelSerialToDate(value) {
    if (value === null || value === undefined || value === "") return null;
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
    if (typeof value === "number" && value > 20000 && value < 70000) {
        // Excel epoch (1899-12-30 UTC) + WIB midnight offset
        const ms = Math.round((value - 25569) * 86400 * 1000);
        const d = new Date(ms);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const str = String(value).trim();
    const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/.exec(str);
    if (dmy) {
        const day = Number(dmy[1]);
        const month = Number(dmy[2]);
        const year = dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
        const d = new Date(Date.UTC(year, month - 1, day, 3, 0, 0));
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const parsed = new Date(str);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseRupiahAmount(text) {
    if (!text) return 0;
    // Prefer explicit "Total Rp ..." if present
    const totalMatch = /total\s*(?:biaya|estimasi|harga)?\s*[:=]?\s*(?:rp\.?\s*)([\d.,]+)/i.exec(text);
    if (totalMatch) {
        const num = Number(totalMatch[1].replace(/\./g, "").replace(/,\d+$/, ""));
        if (Number.isFinite(num) && num >= 1000 && num <= 500000000) return num;
    }
    // Otherwise check single "Rp ..." line items and sum them (ignoring specs like "256GB")
    const matches = [...text.matchAll(/rp\.?\s*([\d]{1,3}(?:\.[\d]{3})+|\d{4,9})/gi)];
    if (matches.length === 0) return 0;
    const nums = matches
        .map(m => Number(m[1].replace(/\./g, "")))
        .filter(n => Number.isFinite(n) && n >= 1000 && n <= 500000000);
    if (nums.length === 0) return 0;
    if (nums.length === 1) return nums[0];
    // If the largest number equals the sum of the rest, it's already a total
    const max = Math.max(...nums);
    const sumOthers = nums.reduce((a, b) => a + b, 0) - max;
    if (max === sumOthers) return max;
    return nums.reduce((a, b) => a + b, 0);
}

function splitCommentToDiagnosis(commentText, sheetStatusLabel) {
    const clean = (commentText || "").replace(/\r\n/g, "\n").trim();
    if (!clean) return null;

    const estimasi_biaya = parseRupiahAmount(clean);

    // Split around ACC / Penawaran / Solusi / Cancel markers when present
    const splitMatch = /\n\s*(?=(?:acc\b|penawaran\b|solusi\b|tindakan\b|rekomendasi\b|estimasi\b|cancel\b|batal\b))/i.exec(clean);
    let masalah = "";
    let solusi = "";

    if (splitMatch && splitMatch.index > 20) {
        masalah = clean.slice(0, splitMatch.index).trim();
        solusi = clean.slice(splitMatch.index).trim();
    } else {
        masalah = clean;
        if (/cancel|batal/i.test(clean) || /CANCEL/i.test(sheetStatusLabel || "")) {
            solusi = "Unit dibatalkan / cancel sesuai konfirmasi pelanggan.";
        } else if (/acc/i.test(clean)) {
            solusi = "Disetujui (ACC) sesuai rincian pengecekan dan penawaran.";
        } else {
            solusi = "Hasil pengecekan teknis tercatat dari arsip servis 2026.";
        }
    }

    return {
        masalah: masalah.slice(0, 8000),
        solusi: solusi.slice(0, 8000),
        estimasi_biaya
    };
}

function resolveStatus({ bgRgb, tglKirim, commentText }) {
    if (bgRgb && COLOR_STATUS_MAP[bgRgb]) {
        return COLOR_STATUS_MAP[bgRgb];
    }
    if (tglKirim) {
        return { status: "diambil", label: "DIAMBIL (BERDASARKAN TGL KIRIM)" };
    }
    if (commentText) {
        if (/\bcancel\b|\bbatal\b/i.test(commentText)) {
            return { status: "dibatalkan", label: "CANCEL (DARI CATATAN)" };
        }
        return { status: "didiagnosis", label: "SUDAH DICEK (TANPA WARNA STATUS)" };
    }
    return { status: "diterima", label: "DITERIMA (BELUM ADA STATUS WARNA)" };
}

function parseWorkbook(filePath) {
    const XLSX = loadXlsx();
    const wb = XLSX.readFile(filePath, { cellStyles: true });
    const records = [];

    for (const sheetName of wb.SheetNames) {
        const ws = wb.Sheets[sheetName];
        if (!ws || !ws["!ref"]) continue;
        const range = XLSX.utils.decode_range(ws["!ref"]);

        for (let r = 7; r <= range.e.r + 1; r++) {
            const cellB = ws["B" + r];
            const cellC = ws["C" + r];
            const bpbsRaw = cellB?.v;
            if (bpbsRaw === undefined || bpbsRaw === null || bpbsRaw === "") continue;

            const bpbs = String(bpbsRaw).trim().replace(/\.0$/, "");
            if (!/^\d{5,7}$/.test(bpbs)) continue;

            const bgRgb = normalizeRgb(cellC?.s?.fgColor?.rgb || cellC?.s?.bgColor?.rgb || "");
            const commentText = Array.isArray(cellC?.c)
                ? cellC.c.map(c => (c.t || "").trim()).filter(Boolean).join("\n").trim()
                : "";

            const tglMasuk = excelSerialToDate(ws["N" + r]?.v);
            const tglKirim = excelSerialToDate(ws["O" + r]?.v);
            const resolved = resolveStatus({ bgRgb, tglKirim, commentText });
            const diagnosis = splitCommentToDiagnosis(commentText, resolved.label);

            records.push({
                sheet: sheetName,
                row: r,
                bpbs,
                customerName: String(cellC?.v || "").trim(),
                bgRgb: bgRgb || "NONE",
                status: resolved.status,
                sheetStatusLabel: resolved.label,
                tglMasuk,
                tglKirim,
                commentText,
                diagnosis
            });
        }
    }

    return records;
}

async function main() {
    const args = process.argv.slice(2);
    const apply = args.includes("--apply");
    const overwriteDiagnosis = args.includes("--overwrite-diagnosis");
    const sourceArg = args.find(a => a.startsWith("--source="));
    const jsonArg = args.find(a => a.startsWith("--json="));
    const exportJsonArg = args.find(a => a.startsWith("--export-json="));

    let records = [];
    if (jsonArg) {
        const jsonPath = path.resolve(process.cwd(), jsonArg.slice("--json=".length));
        if (!fs.existsSync(jsonPath)) {
            console.error(`File JSON tidak ditemukan: ${jsonPath}`);
            process.exit(1);
        }
        console.log(`[ENRICH-2026] Mode: ${apply ? "APPLY (WRITE TO DB)" : "DRY-RUN (READ-ONLY PREVIEW)"}`);
        console.log(`[ENRICH-2026] JSON Source: ${jsonPath}`);
        const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
        records = (Array.isArray(parsed) ? parsed : parsed.records || []).map(r => ({
            ...r,
            tglMasuk: r.tglMasuk ? new Date(r.tglMasuk) : null,
            tglKirim: r.tglKirim ? new Date(r.tglKirim) : null
        }));
    } else {
        const defaultSource = path.resolve(__dirname, "../../migrationfromoldmethod/SERVICE 2026.xlsx");
        const sourcePath = sourceArg ? path.resolve(process.cwd(), sourceArg.slice("--source=".length)) : defaultSource;
        if (!fs.existsSync(sourcePath)) {
            console.error(`File sumber tidak ditemukan: ${sourcePath}`);
            process.exit(1);
        }
        console.log(`[ENRICH-2026] Mode: ${exportJsonArg ? "EXPORT JSON" : apply ? "APPLY (WRITE TO DB)" : "DRY-RUN (READ-ONLY PREVIEW)"}`);
        console.log(`[ENRICH-2026] Source: ${sourcePath}`);
        records = parseWorkbook(sourcePath);

        if (exportJsonArg) {
            const outPath = path.resolve(process.cwd(), exportJsonArg.slice("--export-json=".length));
            fs.mkdirSync(path.dirname(outPath), { recursive: true });
            const payload = {
                generatedAt: new Date().toISOString(),
                sourceFile: path.basename(sourcePath),
                totalRecords: records.length,
                records
            };
            fs.writeFileSync(outPath, JSON.stringify(payload), "utf8");
            const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
            console.log(`[ENRICH-2026] Berhasil ekspor ${records.length} baris ke ${outPath} (${sizeKb} KB)`);
            return;
        }
    }

    // Deduplicate/group by BPBS (keep order for shared BPBS suffix matching like 213946, 213946-2)
    const bpbsGroups = new Map();
    for (const rec of records) {
        if (!bpbsGroups.has(rec.bpbs)) bpbsGroups.set(rec.bpbs, []);
        bpbsGroups.get(rec.bpbs).push(rec);
    }

    const statusSummary = {};
    let withComment = 0;
    let withEstimasi = 0;
    for (const rec of records) {
        statusSummary[rec.status] = (statusSummary[rec.status] || 0) + 1;
        if (rec.commentText) withComment++;
        if (rec.diagnosis?.estimasi_biaya > 0) withEstimasi++;
    }

    console.log("\n=== RINGKASAN EXCEL (SERVICE 2026.xlsx) ===");
    console.log(`Total baris BPBS valid : ${records.length} (${bpbsGroups.size} BPBS unik)`);
    console.log(`Dengan komentar detail : ${withComment}`);
    console.log(`Dengan estimasi Rp > 0 : ${withEstimasi}`);
    console.log("Distribusi status ERP  :", statusSummary);

    console.log("\n=== CONTOH HASIL PARSING (3 SAMPLE) ===");
    const samples = records.filter(r => r.diagnosis && r.diagnosis.estimasi_biaya > 0).slice(0, 3);
    for (const s of samples) {
        console.log(`\n- BPBS ${s.bpbs} (${s.sheet} R${s.row}) | ${s.customerName}`);
        console.log(`  Warna: ${s.bgRgb} -> Status ERP: ${s.status} (${s.sheetStatusLabel})`);
        console.log(`  Estimasi Biaya : Rp ${s.diagnosis.estimasi_biaya.toLocaleString("id-ID")}`);
        console.log(`  Masalah        : ${s.diagnosis.masalah.replace(/\n/g, " | ").slice(0, 140)}...`);
        console.log(`  Solusi         : ${s.diagnosis.solusi.replace(/\n/g, " | ").slice(0, 140)}...`);
    }

    // Attempt DB match preview / apply
    let prisma;
    try {
        prisma = require("../src/config/database");
        const allTickets = await prisma.tiketServis.findMany({
            select: {
                id: true,
                nomor_tiket: true,
                status: true,
                tgl_diambil: true,
                completed_at: true,
                diagnosis: { select: { id: true, estimasi_biaya: true } },
                log_perbaikan: {
                    where: { catatan: { startsWith: "[Migrasi 2026" } },
                    select: { id: true }
                }
            }
        });

        const ticketByNomor = new Map(allTickets.map(t => [String(t.nomor_tiket).trim(), t]));

        let matchedTickets = 0;
        let unmatchedRows = 0;
        let wouldUpdateStatus = 0;
        let wouldCreateDiagnosis = 0;
        let wouldUpdateDiagnosis = 0;
        let wouldCreateLog = 0;

        const seenTicketIds = new Set();

        for (const [bpbs, group] of bpbsGroups.entries()) {
            for (let idx = 0; idx < group.length; idx++) {
                const rec = group[idx];
                const candidateKeys = idx === 0
                    ? [bpbs, `${bpbs}-1`]
                    : [`${bpbs}-${idx + 1}`];
                const ticket = candidateKeys.map(k => ticketByNomor.get(k)).find(Boolean);
                if (!ticket || seenTicketIds.has(ticket.id)) {
                    unmatchedRows++;
                    continue;
                }
                seenTicketIds.add(ticket.id);
                matchedTickets++;

                const needsStatusUpdate = ticket.status !== rec.status;
                const needsDiagnosisCreate = Boolean(rec.diagnosis && !ticket.diagnosis);
                const isPlaceholderDiagnosis = Boolean(ticket.diagnosis && Number(ticket.diagnosis.estimasi_biaya || 0) === 0);
                const needsDiagnosisUpdate = Boolean(rec.diagnosis && ticket.diagnosis && (overwriteDiagnosis || isPlaceholderDiagnosis));
                const needsLogCreate = Boolean(
                    (rec.commentText || rec.sheetStatusLabel) &&
                    (!ticket.log_perbaikan || ticket.log_perbaikan.length === 0)
                );

                if (needsStatusUpdate) wouldUpdateStatus++;
                if (needsDiagnosisCreate) wouldCreateDiagnosis++;
                if (needsDiagnosisUpdate) wouldUpdateDiagnosis++;
                if (needsLogCreate) wouldCreateLog++;

                if (apply) {
                    if (needsStatusUpdate || (rec.tglKirim && !ticket.tgl_diambil)) {
                        const updateData = {};
                        if (needsStatusUpdate) updateData.status = rec.status;
                        if (rec.status === "diambil" && !ticket.tgl_diambil) {
                            updateData.tgl_diambil = rec.tglKirim || rec.tglMasuk || new Date();
                        }
                        if ((rec.status === "diambil" || rec.status === "selesai") && !ticket.completed_at) {
                            updateData.completed_at = rec.tglKirim || rec.tglMasuk || new Date();
                        }
                        if (Object.keys(updateData).length > 0) {
                            await prisma.tiketServis.update({
                                where: { id: ticket.id },
                                data: updateData
                            });
                        }
                    }

                    if (needsDiagnosisCreate) {
                        await prisma.diagnosis.create({
                            data: {
                                tiket_id: ticket.id,
                                masalah: rec.diagnosis.masalah,
                                solusi: rec.diagnosis.solusi,
                                estimasi_biaya: rec.diagnosis.estimasi_biaya,
                                ...(rec.tglMasuk ? { created_at: rec.tglMasuk } : {})
                            }
                        });
                    } else if (needsDiagnosisUpdate) {
                        await prisma.diagnosis.update({
                            where: { tiket_id: ticket.id },
                            data: {
                                masalah: rec.diagnosis.masalah,
                                solusi: rec.diagnosis.solusi,
                                estimasi_biaya: rec.diagnosis.estimasi_biaya
                            }
                        });
                    }

                    if (needsLogCreate) {
                        const header = `[Migrasi 2026 - ${rec.sheet}] Status Sheet: ${rec.sheetStatusLabel}`;
                        const catatan = rec.commentText ? `${header}\n\n${rec.commentText}` : header;
                        await prisma.logPerbaikan.create({
                            data: {
                                tiket_id: ticket.id,
                                fase: rec.status === "dibatalkan" ? "Pembatalan" : "Diagnosis",
                                catatan,
                                ...(rec.tglMasuk ? { created_at: rec.tglMasuk } : {})
                            }
                        });
                    }
                }
            }
        }

        console.log("\n=== PENCOCOKAN DATABASE ===");
        console.log(`Total tiket di DB      : ${allTickets.length}`);
        console.log(`Cocok dengan BPBS 2026 : ${matchedTickets}`);
        console.log(`Belum ada di DB        : ${unmatchedRows}`);
        console.log(`${apply ? "Updated" : "Akan update"} status      : ${wouldUpdateStatus}`);
        console.log(`${apply ? "Created" : "Akan buat"} Diagnosis    : ${wouldCreateDiagnosis}`);
        console.log(`${apply ? "Updated" : "Akan upgrade"} Diagnosis : ${wouldUpdateDiagnosis}`);
        console.log(`${apply ? "Created" : "Akan buat"} LogPerbaikan : ${wouldCreateLog}`);
    } catch (dbErr) {
        console.log(`\n[INFO] Database lokal tidak terhubung (${dbErr.message.split("\n")[0]}). Preview Excel di atas tetap valid dan skrip siap dijalankan di server/staging.`);
    } finally {
        if (prisma) await prisma.$disconnect().catch(() => {});
    }
}

main().catch((err) => {
    console.error("[ENRICH-2026] Error:", err);
    process.exit(1);
});
