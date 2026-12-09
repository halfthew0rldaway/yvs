const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const { generateNomorTiket, getNextNomorTiket, createWithNextBpbs } = require("../../src/utils/tiket");
const {
    parseCsv,
    getHistoricalCompletion,
    runBpbsMigration,
    extractRecords,
    normalizePhoneStrict,
    parseExcelOrCsvDate,
    mapJenisPerangkat,
    mapTicketStatus
} = require("../../scripts/migrate-bpbs");

describe("BPBS Ticket Numbering & Migration Helpers", () => {
    test("generateNomorTiket formats pure numeric BPBS sequence", () => {
        assert.equal(generateNomorTiket(215323), "215323");
    });

    test("getNextNomorTiket continues from highest numeric BPBS and ignores legacy SRV- codes", async () => {
        const mockPrisma = {
            tiketServis: {
                findMany: async () => [
                    { nomor_tiket: "SRV-2026-001" },
                    { nomor_tiket: "214900" },
                    { nomor_tiket: "215322" },
                    { nomor_tiket: "215320-2" }
                ]
            }
        };
        assert.equal(await getNextNomorTiket(mockPrisma), "215323");
        assert.equal(await getNextNomorTiket(mockPrisma, 2), "215325");
    });

    test("getNextNomorTiket falls back to baseline 215262 when no numeric BPBS exists yet", async () => {
        const mockPrisma = {
            tiketServis: {
                findMany: async () => [{ nomor_tiket: "SRV-2026-009" }]
            }
        };
        assert.equal(await getNextNomorTiket(mockPrisma), "215262");
    });

    test("concurrent ticket creation retries at the next number without leaving a gap", async () => {
        const rows = [{ nomor_tiket: "215261" }];
        const client = { tiketServis: { findMany: async () => rows.slice() } };
        const create = async (number) => {
            if (rows.some(row => row.nomor_tiket === number)) {
                throw Object.assign(new Error("Duplicate ticket number"), {
                    code: "P2002",
                    meta: { target: "TiketServis_nomor_tiket_key" }
                });
            }
            rows.push({ nomor_tiket: number });
            return number;
        };

        const results = await Promise.all([
            createWithNextBpbs(client, create),
            createWithNextBpbs(client, create)
        ]);
        assert.deepEqual(results.sort(), ["215262", "215263"]);
    });

    test("scientific notation supplied as text is not saved as a phone number", () => {
        assert.equal(normalizePhoneStrict("8.12346E+10", "081234567890", "Customer").phone, "081234567890");
        assert.equal(normalizePhoneStrict("8.12346E+10", "", "Customer").missing, true);
    });

    test("invalid calendar dates are not rolled over to the following month", () => {
        assert.equal(parseExcelOrCsvDate("31/02/2026", ""), null);
    });

    test("a date-only exit never records completion before intake", () => {
        const intake = parseExcelOrCsvDate("10/02/2026", "15:30");
        const dateOnly = parseExcelOrCsvDate("10/02/2026", "");
        const before = parseExcelOrCsvDate("09/02/2026", "");
        const after = parseExcelOrCsvDate("11/02/2026", "");
        assert.equal(getHistoricalCompletion(intake, dateOnly), intake);
        assert.equal(getHistoricalCompletion(intake, before), null);
        assert.equal(getHistoricalCompletion(intake, after), after);
    });

    test("the former cleanup option is rejected before any database write", async () => {
        await assert.rejects(
            runBpbsMigration([{ sheetName: "README", rows: [["Example"]] }], { apply: true, cleanDummy: true }),
            /Pembersihan.*dinonaktifkan/
        );
    });

    test("a shared receipt preserves different serials and reports populated rows without BPBS", () => {
        const sheets = [{ sheetName: "JANUARI", rows: [
            ["BPBS", "NAMA PELANGGAN", "SERIAL NUMBER", "TGL MASUK"],
            ["012345", "Sample customer", "DEVICE1", "01/01/2026"],
            ["12345", "Sample customer", "DEVICE2", "01/01/2026"],
            ["12345", "Sample customer", "DEVICE2", "01/01/2026"],
            ["", "Sample customer", "DEVICE3", "01/01/2026"]
        ] }];
        const { records, stats } = extractRecords(sheets);
        assert.deepEqual(records.map(r => [r.bpbs, r.serialNumber]), [["12345", "DEVICE1"], ["12345-2", "DEVICE2"]]);
        assert.equal(stats.issueCount, 1);
        assert.deepEqual(stats.issues.map(r => r.row), [5]);
    });

    test("preview bases the next BPBS on the existing ERP sequence", async () => {
        const client = { tiketServis: { findMany: async () => [{ nomor_tiket: "215290" }] } };
        const sheets = [{ sheetName: "JANUARI", rows: [
            ["BPBS", "NAMA PELANGGAN", "TGL MASUK"],
            ["212345", "Sample customer", "01/01/2025"]
        ] }];
        const result = await runBpbsMigration(sheets, { client });
        assert.equal(result.preview.nextTicketAfterImport, "215291");
    });

    test("CSV parser handles quoted commas and escaped quotes cleanly", () => {
        const rows = parseCsv('1,214786,"ULY, IBU","MONITOR ""SAMSUNG"" 24"');
        assert.equal(rows.length, 1);
        assert.deepEqual(rows[0], ["1", "214786", "ULY, IBU", 'MONITOR "SAMSUNG" 24']);
    });

    test("migration helpers normalize Indonesian phones, dates, device types, and statuses", () => {
        assert.equal(normalizePhoneStrict("85717754433", "", "RIZKI").phone, "085717754433");
        assert.equal(normalizePhoneStrict("", "8118144800", "ERLANGGA").phone, "08118144800");
        assert.equal(normalizePhoneStrict("", "", "TANPA HP").missing, true);

        const dt = parseExcelOrCsvDate("01/08/2026", "11:55");
        assert.ok(dt instanceof Date && !Number.isNaN(dt.getTime()));
        assert.equal(dt.toISOString(), "2026-08-01T04:55:00.000Z");

        assert.equal(mapJenisPerangkat("NOTEBOOK"), "Laptop");
        assert.equal(mapJenisPerangkat("CPU"), "Desktop PC");
        assert.equal(mapJenisPerangkat("PRINTER"), "Printer");
        assert.equal(mapTicketStatus("DIAMBIL", "OKE", "GANTI SSD", "WISNU"), "diambil");
        assert.equal(mapTicketStatus("DIAMBIL", "CANCEL", "CANCEL", "CANCEL"), "dibatalkan");
        assert.equal(mapTicketStatus("", "OKE", "CLEANING", "SOPYAN"), "selesai");
    });
});
