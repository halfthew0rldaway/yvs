#!/usr/bin/env node
/**
 * Assign real technician handlers (teknisi_id), exit dates (TGL KELUAR),
 * and QC inspector names (checklist_qc.qc_by) from SERVICE 2026.xlsx Col S (TEKNISI) & Col R (TGL KELUAR).
 *
 * Usage:
 *   node scripts/assign-handlers-2026.js --export-json=../migrationfromoldmethod/bpbs-2026-handlers.json
 *   node scripts/assign-handlers-2026.js --apply --json=/tmp/bpbs-2026-handlers.json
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
    throw new Error("Package 'xlsx' tidak tersedia.");
}

function excelSerialToDate(value) {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value === "number" && value > 20000 && value < 70000) {
        const d = new Date(Math.round((value - 25569) * 86400 * 1000));
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const parsed = new Date(String(value).trim());
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const NAME_ALIASES = {
    wisnu: "wisnu",
    sopyan: "sopyan",
    sopian: "sopyan",
    sofyan: "sopyan",
    mukana: "mukana",
    nana: "mukana",
    maya: "maya",
    dedi: "dedi",
    fikri: "fikri",
    zidan: "zidan",
    heri: "heri",
    hery: "heri",
    tizar: "tizar",
    fery: "fery",
    feri: "fery"
};

const NON_HANDLER_TOKENS = new Set(["", "CANCEL", "OKE", "OK", "GARANSI", "-", "BELUM"]);

function parseHandlerTokens(raw) {
    if (!raw) return [];
    const cleaned = String(raw).trim().toUpperCase();
    if (NON_HANDLER_TOKENS.has(cleaned)) return [];
    return cleaned
        .split(/[+,\/]|\bDAN\b/i)
        .map(t => t.trim())
        .filter(t => t && !NON_HANDLER_TOKENS.has(t));
}

function titleCase(str) {
    return str.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

function extractHandlersFromWorkbook(filePath) {
    const XLSX = loadXlsx();
    const wb = XLSX.readFile(filePath);
    const records = [];

    for (const sheetName of wb.SheetNames) {
        const ws = wb.Sheets[sheetName];
        if (!ws || !ws["!ref"]) continue;
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
        for (let i = 6; i < rows.length; i++) {
            const row = rows[i];
            const bpbs = String(row[1] ?? "").trim().replace(/\.0$/, "");
            if (!/^\d{5,7}$/.test(bpbs)) continue;

            const teknisiRaw = String(row[18] || "").trim(); // Col S
            const statusText = String(row[19] || "").trim(); // Col T
            const hasil = String(row[15] || "").trim();      // Col P
            const tglKeluar = excelSerialToDate(row[17]);    // Col R

            records.push({
                sheet: sheetName,
                bpbs,
                teknisiRaw,
                statusText,
                hasil,
                tglKeluar: tglKeluar ? tglKeluar.toISOString() : null
            });
        }
    }
    return records;
}

async function main() {
    const args = process.argv.slice(2);
    const apply = args.includes("--apply");
    const exportJsonArg = args.find(a => a.startsWith("--export-json="));
    const jsonArg = args.find(a => a.startsWith("--json="));

    if (exportJsonArg) {
        const defaultSource = path.resolve(__dirname, "../../migrationfromoldmethod/SERVICE 2026.xlsx");
        const outPath = path.resolve(process.cwd(), exportJsonArg.slice("--export-json=".length));
        const records = extractHandlersFromWorkbook(defaultSource);
        fs.writeFileSync(outPath, JSON.stringify({ total: records.length, records }), "utf8");
        console.log(`[HANDLERS-2026] Exported ${records.length} rows to ${outPath}`);
        return;
    }

    if (!jsonArg) {
        console.error("Gunakan --export-json=... atau --json=...");
        process.exit(1);
    }

    const jsonPath = path.resolve(process.cwd(), jsonArg.slice("--json=".length));
    const { records } = JSON.parse(fs.readFileSync(jsonPath, "utf8"));

    const prisma = require("../src/config/database");
    const users = await prisma.user.findMany({
        select: { id: true, nama: true, username: true, role: true }
    });

    // Build lookup by canonical first name
    const userByCanonical = new Map();
    for (const u of users) {
        const first = String(u.nama || "").trim().split(/[\s(]/)[0].toLowerCase();
        if (first) userByCanonical.set(first, u);
    }

    const allTickets = await prisma.tiketServis.findMany({
        select: {
            id: true,
            nomor_tiket: true,
            teknisi_id: true,
            tgl_diambil: true,
            completed_at: true,
            checklist_qc: true
        }
    });
    const ticketByNomor = new Map(allTickets.map(t => [String(t.nomor_tiket).trim(), t]));

    const bpbsGroups = new Map();
    for (const rec of records) {
        if (!bpbsGroups.has(rec.bpbs)) bpbsGroups.set(rec.bpbs, []);
        bpbsGroups.get(rec.bpbs).push(rec);
    }

    const seenTicketIds = new Set();
    let updatedTeknisi = 0;
    let updatedQcBy = 0;
    let updatedExitDate = 0;
    const assignedBreakdown = {};
    const externalHandlers = {};

    for (const [bpbs, group] of bpbsGroups.entries()) {
        for (let idx = 0; idx < group.length; idx++) {
            const rec = group[idx];
            const keys = idx === 0 ? [bpbs, `${bpbs}-1`] : [`${bpbs}-${idx + 1}`];
            const ticket = keys.map(k => ticketByNomor.get(k)).find(Boolean);
            if (!ticket || seenTicketIds.has(ticket.id)) continue;
            seenTicketIds.add(ticket.id);

            const tokens = parseHandlerTokens(rec.teknisiRaw);
            let matchedUser = null;
            for (const tok of tokens) {
                const canonical = NAME_ALIASES[tok.toLowerCase()] || tok.toLowerCase();
                if (userByCanonical.has(canonical)) {
                    matchedUser = userByCanonical.get(canonical);
                    break;
                }
            }

            // Fallback: check "DIANTAR MUKANA" / "DIANTAR SOPYAN" in Col T
            if (!matchedUser && rec.statusText) {
                const st = rec.statusText.toLowerCase();
                for (const [alias, canonical] of Object.entries(NAME_ALIASES)) {
                    if (st.includes(alias) && userByCanonical.has(canonical)) {
                        matchedUser = userByCanonical.get(canonical);
                        break;
                    }
                }
            }

            const updateData = {};
            if (matchedUser && ticket.teknisi_id !== matchedUser.id) {
                updateData.teknisi_id = matchedUser.id;
                updatedTeknisi++;
            }
            if (matchedUser) {
                const key = matchedUser.nama.split("(")[0].trim();
                assignedBreakdown[key] = (assignedBreakdown[key] || 0) + 1;
            } else if (tokens.length > 0) {
                const ext = tokens.join(" + ");
                externalHandlers[ext] = (externalHandlers[ext] || 0) + 1;
            }

            if (rec.tglKeluar) {
                const exitDate = new Date(rec.tglKeluar);
                if (!ticket.tgl_diambil) {
                    updateData.tgl_diambil = exitDate;
                    updatedExitDate++;
                }
                if (!ticket.completed_at) {
                    updateData.completed_at = exitDate;
                }
            }

            // Update checklist_qc.qc_by to real handler name if it currently says Auto-QC
            if (
                ticket.checklist_qc &&
                typeof ticket.checklist_qc === "object" &&
                ticket.checklist_qc.qc_by === "Migrasi 2026 (Auto-QC)" &&
                tokens.length > 0
            ) {
                const handlerDisplay = tokens.map(titleCase).join(" + ");
                updateData.checklist_qc = {
                    ...ticket.checklist_qc,
                    qc_by: matchedUser ? handlerDisplay : `${handlerDisplay} (Arsip 2026)`
                };
                updatedQcBy++;
            }

            if (apply && Object.keys(updateData).length > 0) {
                await prisma.tiketServis.update({
                    where: { id: ticket.id },
                    data: updateData
                });
            }
        }
    }

    console.log(`\n=== RINGKASAN HANDLER 2026 (${apply ? "APPLIED" : "DRY-RUN"}) ===`);
    console.log(`Updated teknisi_id  : ${updatedTeknisi}`);
    console.log(`Updated qc_by       : ${updatedQcBy}`);
    console.log(`Updated tgl_diambil : ${updatedExitDate}`);
    console.log("Distribusi teknisi DB :", assignedBreakdown);
    console.log("Handler luar/non-DB   :", externalHandlers);

    await prisma.$disconnect();
}

main().catch(err => {
    console.error("[HANDLERS-2026] Error:", err);
    process.exit(1);
});
