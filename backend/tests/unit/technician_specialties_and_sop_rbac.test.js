const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const {
    normalizeSpecialties,
    parseSpecialtiesInput,
    inferRecommendedSpecialties,
    hasMatchingSpecialty
} = require("../../src/utils/technicianSpecialties");
const { expandPermissions } = require("../../src/config/permissions");
const prisma = require("../../src/config/database");
const userController = require("../../src/controllers/user.controller");
const dashboardController = require("../../src/controllers/dashboard.controller");

function mockRes() {
    const out = { statusCode: 200, body: null };
    const res = {
        status(code) {
            out.statusCode = code;
            return res;
        },
        json(payload) {
            out.body = payload;
            return res;
        }
    };
    return { out, res };
}

describe("Technician Specialties & Lead RBAC Safeguards", () => {
    test("normalizeSpecialties deduplicates, canonicalizes case/aliases, and preserves canonical order", () => {
        assert.deepEqual(normalizeSpecialties(["printer", "HARDWARE", "sw", "printer"]), ["Hardware", "Software", "Printer"]);
        assert.deepEqual(normalizeSpecialties("software, hardware"), ["Hardware", "Software"]);
        assert.deepEqual(normalizeSpecialties('["Printer","Hardware"]'), ["Hardware", "Printer"]);
        assert.deepEqual(normalizeSpecialties(null), []);
    });

    test("parseSpecialtiesInput rejects unknown specialty strings cleanly", () => {
        const ok = parseSpecialtiesInput(["Hardware", "Printer"]);
        assert.equal(ok.provided, true);
        assert.equal(ok.error, undefined);
        assert.deepEqual(ok.value, ["Hardware", "Printer"]);

        const bad = parseSpecialtiesInput(["Hardware", "TukangCat"]);
        assert.equal(bad.provided, true);
        assert.match(bad.error, /TukangCat/);
    });

    test("inferRecommendedSpecialties detects Hardware, Software, Printer, and hybrid tickets", () => {
        assert.deepEqual(
            inferRecommendedSpecialties({ jenis_perangkat: "Printer", keluhan: "Hasil cetak bergaris putih dan head buntu" }),
            ["Printer"]
        );
        assert.deepEqual(
            inferRecommendedSpecialties({ jenis_perangkat: "Laptop", keluhan: "Blue screen saat boot, minta install ulang Windows" }),
            ["Software"]
        );
        assert.deepEqual(
            inferRecommendedSpecialties({ jenis_perangkat: "Laptop", keluhan: "Ganti SSD NVMe dan install ulang Windows 11" }),
            ["Hardware", "Software"]
        );
        assert.equal(hasMatchingSpecialty(["Printer"], ["Printer"]), true);
        assert.equal(hasMatchingSpecialty(["Software"], ["Printer"]), false);
    });

    test("sop.manage and wiki.manage automatically expand to their respective view permissions", () => {
        const sopManager = expandPermissions(["sop.manage"]);
        assert.equal(sopManager.includes("sop.view"), true);
        assert.equal(sopManager.includes("wiki.manage"), false);

        const wikiManager = expandPermissions(["wiki.manage"]);
        assert.equal(wikiManager.includes("wiki.view"), true);
        assert.equal(wikiManager.includes("sop.manage"), false);
    });

    test("userController.createUser rejects invalid specialization input with 400", async () => {
        const { out, res } = mockRes();
        await userController.createUser(
            {
                body: {
                    nama: "Teknisi Uji",
                    email: "uji@workshop.com",
                    password: "password123",
                    spesialisasi: ["InvalidDivision"]
                }
            },
            res
        );
        assert.equal(out.statusCode, 400);
        assert.match(out.body.message, /Spesialisasi tidak dikenal/);
    });

    test("userController.getAllUsers filters and paginates accurately by spesialisasi", async () => {
        const origFindMany = prisma.user.findMany;
        const origCount = prisma.user.count;
        prisma.user.findMany = async () => [
            { id: 1, nama: "Budi", username: "budi", email: "b@w.com", role: "teknisi", spesialisasi: ["Hardware", "Software"], is_super_admin: false, user_roles: [], foto_profile: null, created_at: new Date(), tiket_servis: [] },
            { id: 2, nama: "Nana", username: "nana", email: "n@w.com", role: "teknisi", spesialisasi: ["Printer"], is_super_admin: false, user_roles: [], foto_profile: null, created_at: new Date(), tiket_servis: [] },
            { id: 3, nama: "Fikri", username: "fikri", email: "f@w.com", role: "teknisi", spesialisasi: ["Software"], is_super_admin: false, user_roles: [], foto_profile: null, created_at: new Date(), tiket_servis: [] }
        ];
        prisma.user.count = async () => 3;
        try {
            const { out, res } = mockRes();
            await userController.getAllUsers({ query: { spesialisasi: "Printer", page: "1", limit: "10" } }, res);
            assert.equal(out.statusCode, 200);
            assert.equal(out.body.pagination.total, 1);
            assert.equal(out.body.data.length, 1);
            assert.equal(out.body.data[0].nama, "Nana");
        } finally {
            prisma.user.findMany = origFindMany;
            prisma.user.count = origCount;
        }
    });

    test("dashboardController.teknisiList returns normalized specialties and active ticket counts", async () => {
        const origFindMany = prisma.user.findMany;
        prisma.user.findMany = async () => [
            {
                id: 10,
                nama: "Budi Santoso",
                email: "budi@workshop.com",
                foto_profile: null,
                spesialisasi: ["hardware", "software"],
                user_roles: [{ role: { name: "Kepala Teknisi", slug: "kepala-teknisi" } }],
                tiket_servis: [{ id: 1 }, { id: 2 }]
            }
        ];
        try {
            const { out, res } = mockRes();
            await dashboardController.teknisiList({}, res);
            assert.equal(out.statusCode, 200);
            assert.deepEqual(out.body[0].spesialisasi, ["Hardware", "Software"]);
            assert.equal(out.body[0].active_tickets_count, 2);
            assert.equal(out.body[0].roles[0].slug, "kepala-teknisi");
        } finally {
            prisma.user.findMany = origFindMany;
        }
    });
});
