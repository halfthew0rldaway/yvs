const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const {
    normalizeSpecialties,
    parseSpecialtiesInput,
    inferRecommendedSpecialties,
    hasMatchingSpecialty
} = require("../../src/utils/technicianSpecialties");
const { expandPermissions, buildRolePresets, RESERVED_ROLE_PERMISSIONS } = require("../../src/config/permissions");
const prisma = require("../../src/config/database");
const userController = require("../../src/controllers/user.controller");
const dashboardController = require("../../src/controllers/dashboard.controller");
const roleController = require("../../src/controllers/role.controller");
const repairWikiController = require("../../src/controllers/repair-wiki.controller");
const tiketController = require("../../src/controllers/tiket-servis.controller");
const { normalizeDeviceType } = require("../../src/utils/normalize");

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

    test("buildRolePresets and roleController.getPresets expose valid assignable presets and dependency rules", async () => {
        const presets = buildRolePresets();
        const reserved = new Set(RESERVED_ROLE_PERMISSIONS);
        assert.ok(presets.some(p => p.key === "kepala-teknisi"));
        assert.ok(presets.some(p => p.key === "logistik"));
        for (const preset of presets) {
            assert.ok(preset.permissions.length > 0, `${preset.key} has permissions`);
            for (const code of preset.permissions) {
                assert.equal(reserved.has(code), false, `${preset.key} must not include reserved ${code}`);
            }
        }

        const { out: catOut, res: catRes } = mockRes();
        await roleController.getCatalog({}, catRes);
        assert.equal(catOut.statusCode, 200);
        const cancelPerm = catOut.body.find(item => item.code === "tickets.cancel");
        assert.equal(cancelPerm.sensitive, true);
        assert.ok(cancelPerm.risk_note);

        const { out: presetOut, res: presetRes } = mockRes();
        await roleController.getPresets({}, presetRes);
        assert.equal(presetOut.statusCode, 200);
        assert.equal(presetOut.body.view_implications.sop, "sop.view");
        assert.deepEqual(presetOut.body.form_dependencies["tickets.intake"], ["customers.view", "devices.view"]);
    });

    test("normalizeDeviceType and specialty inference support DVR/CCTV and Konsol Game", () => {
        assert.equal(normalizeDeviceType("dvr"), "DVR / CCTV");
        assert.equal(normalizeDeviceType("nvr cctv"), "DVR / CCTV");
        assert.equal(normalizeDeviceType("ps5"), "Konsol Game");
        assert.deepEqual(inferRecommendedSpecialties({ jenis_perangkat: "DVR / CCTV", keluhan: "Mati total" }), ["Hardware"]);
        assert.deepEqual(inferRecommendedSpecialties({ jenis_perangkat: "Konsol Game", keluhan: "HDMI no display" }), ["Hardware"]);
    });

    test("repairWiki draft review workflow forces pending_review for wiki.contribute and allows approve with wiki.manage", async () => {
        const origCreate = prisma.repairWiki.create;
        const origFind = prisma.repairWiki.findUnique;
        const origUpdate = prisma.repairWiki.update;
        const origBrand = prisma.brand.findFirst;
        const origLog = prisma.activityLog.create;
        let createdData = null;
        prisma.brand.findFirst = async () => null;
        prisma.activityLog.create = async () => ({ id: 1 });
        prisma.repairWiki.create = async ({ data }) => {
            createdData = data;
            return { id: 99, ...data };
        };
        prisma.repairWiki.findUnique = async () => ({ id: 99, judul: "Draft Printer", status: "pending_review" });
        prisma.repairWiki.update = async ({ data }) => ({ id: 99, judul: "Draft Printer", ...data });

        try {
            const { out: draftOut, res: draftRes } = mockRes();
            await repairWikiController.create(
                {
                    user: { id: 5, nama: "Teknisi Biasa" },
                    authorization: { is_super_admin: false, permissions: ["wiki.view", "wiki.contribute"] },
                    body: { judul: "Head Epson Buntu", gejala: "Garis putih", solusi_langkah: "Flushing head", is_public: true }
                },
                draftRes
            );
            assert.equal(draftOut.statusCode, 201);
            assert.equal(createdData.status, "pending_review");
            assert.equal(createdData.is_public, false);

            const { out: appOut, res: appRes } = mockRes();
            await repairWikiController.approve(
                { params: { id: "99" }, user: { id: 2, nama: "Kepala Teknisi" }, authorization: { permissions: ["wiki.manage"] } },
                appRes
            );
            assert.equal(appOut.statusCode, 200);
            assert.equal(appOut.body.data.status, "published");
        } finally {
            prisma.repairWiki.create = origCreate;
            prisma.repairWiki.findUnique = origFind;
            prisma.repairWiki.update = origUpdate;
            prisma.brand.findFirst = origBrand;
            prisma.activityLog.create = origLog;
        }
    });

    test("tiketController.getAll filters accurately by spesialisasi query param", async () => {
        const origFindMany = prisma.tiketServis.findMany;
        const origCount = prisma.tiketServis.count;
        prisma.tiketServis.findMany = async () => [
            { id: 1, nomor_tiket: "T-1", status: "diterima", keluhan: "Head buntu", created_at: new Date(), perangkat: { jenis_perangkat: "Printer", customer: {} }, teknisi: null },
            { id: 2, nomor_tiket: "T-2", status: "diterima", keluhan: "Blue screen", created_at: new Date(), perangkat: { jenis_perangkat: "Laptop", customer: {} }, teknisi: null }
        ];
        prisma.tiketServis.count = async () => 0;
        try {
            const { out, res } = mockRes();
            await tiketController.getAll(
                { query: { spesialisasi: "Printer", page: "1", limit: "10" }, user: { id: 1 }, authorization: { is_super_admin: true, permissions: [] } },
                res
            );
            assert.equal(out.statusCode, 200);
            assert.equal(out.body.pagination.total, 1);
            assert.equal(out.body.data[0].nomor_tiket, "T-1");
        } finally {
            prisma.tiketServis.findMany = origFindMany;
            prisma.tiketServis.count = origCount;
        }
    });
});
