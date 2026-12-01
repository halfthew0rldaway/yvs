const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { normalizeWikiCategory } = require("../../src/utils/normalize");
const { serializePublicArticle } = require("../../src/controllers/tracking.controller");
const { requireTicketMutation } = require("../../src/middleware/auth");

function createMockRes() {
    const res = {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
    };
    return res;
}

describe("Wiki Public Curation & Ticket Intake Edit Safeguards", () => {
    it("normalizeWikiCategory preserves Printer, Edukasi, and all workshop categories", () => {
        assert.equal(normalizeWikiCategory("Printer & Peripheral"), "Printer & Peripheral");
        assert.equal(normalizeWikiCategory("SOP Perawatan Printer Inkjet"), "Printer & Peripheral");
        assert.equal(normalizeWikiCategory("Edukasi & Perawatan"), "Edukasi & Perawatan");
        assert.equal(normalizeWikiCategory("Tips Merawat Laptop Mahasiswa"), "Edukasi & Perawatan");
        assert.equal(normalizeWikiCategory("Engsel / Casing"), "Engsel / Casing");
        assert.equal(normalizeWikiCategory("Pembersihan & Pasta"), "Pembersihan & Pasta");
        assert.equal(normalizeWikiCategory("Audio & Port"), "Audio & Port");
        assert.equal(normalizeWikiCategory("Baterai & Charger"), "Baterai & Charger");
    });

    it("serializePublicArticle strips internal technician metadata and role labels", () => {
        const raw = {
            id: 42,
            judul: "Cara Merawat Printer Inkjet Agar Head Tidak Buntu",
            kategori: "Printer & Peripheral",
            merek: "Epson",
            model_seri: "L3110",
            target_persona: "Pengguna Printer & UMKM",
            public_slug: "cara-merawat-printer-inkjet-agar-head-tidak-buntu",
            public_summary: "Tips mingguan menjaga nozzle tetap lancar untuk usaha cetak.",
            gejala: "Hasil cetak bergaris putih.",
            penyebab: "Tinta jarang dipakai selama lebih dari 2 minggu.",
            solusi_langkah: "1. Cetak nozzle check seminggu sekali.",
            komponen_terkait: "IC Head Internal Secret XYZ",
            tingkat_sukses: 98,
            sumber_tiket_id: 999,
            user: { nama: "Nana (Teknisi Printer)", email: "nana@workshop.com" },
            published_at: new Date("2026-12-01T00:00:00Z"),
            updated_at: new Date("2026-12-01T00:00:00Z"),
        };

        const card = serializePublicArticle(raw, false);
        assert.equal(card.slug, "cara-merawat-printer-inkjet-agar-head-tidak-buntu");
        assert.equal(card.author_nama, "Nana");
        assert.equal(card.target_persona, "Pengguna Printer & UMKM");
        assert.equal("komponen_terkait" in card, false);
        assert.equal("sumber_tiket_id" in card, false);
        assert.equal("tingkat_sukses" in card, false);
        assert.equal("solusi_langkah" in card, false);

        const detail = serializePublicArticle(raw, true);
        assert.equal(detail.solusi_langkah, "1. Cetak nozzle check seminggu sekali.");
        assert.equal("komponen_terkait" in detail, false);
        assert.equal("sumber_tiket_id" in detail, false);
    });

    it("requireTicketMutation gates keluhan, kelengkapan, and harapan_pelanggan behind tickets.intake", () => {
        for (const field of ["keluhan", "kelengkapan", "harapan_pelanggan"]) {
            let calledNext = false;
            const resDeny = createMockRes();
            requireTicketMutation(
                {
                    user: { id: 13 },
                    authorization: { is_super_admin: false, permissions: ["tickets.view", "tickets.repair"] },
                    body: { [field]: "Nilai baru untuk pengujian intake" },
                },
                resDeny,
                () => {
                    calledNext = true;
                }
            );
            assert.equal(calledNext, false);
            assert.equal(resDeny.statusCode, 403);

            const resAllow = createMockRes();
            requireTicketMutation(
                {
                    user: { id: 10 },
                    authorization: { is_super_admin: false, permissions: ["tickets.intake"] },
                    body: { [field]: "Nilai baru untuk pengujian intake" },
                },
                resAllow,
                () => {
                    calledNext = true;
                }
            );
            assert.equal(calledNext, true);
        }
    });
});
