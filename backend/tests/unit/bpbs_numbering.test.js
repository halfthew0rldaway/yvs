const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const { generateNomorTiket, getNextNomorTiket } = require("../../src/utils/tiket");
const {
    parseCsv,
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
