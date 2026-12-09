const { test } = require("node:test");
const assert = require("node:assert/strict");
const runNormalization = require("../../scripts/normalize_database");

function normalizationFixture() {
    const brands = [{ id: 1, nama: "asus" }, { id: 2, nama: "ASUS" }];
    const customers = [
        { id: 1, nama: "  RINA  PUTRI ", nomor_telepon: "+62 812-3456-7890" },
        { id: 2, nama: "Rina", nomor_telepon: "" }
    ];
    const parts = [{ id: 1, brand_id: 1, nama: "Adapter" }];
    const wikis = [{ id: 1, brand_id: 1, judul: "Catatan servis" }];
    const delegate = rows => ({
        findMany: async () => rows.map(row => ({ ...row })),
        update: async ({ where, data }) => Object.assign(rows.find(row => row.id === where.id), data),
        updateMany: async ({ where, data }) => {
            for (const row of rows.filter(row => row.brand_id === where.brand_id)) Object.assign(row, data);
        },
        delete: async ({ where }) => rows.splice(rows.findIndex(row => row.id === where.id), 1)
    });
    const tx = {
        brand: delegate(brands),
        customer: delegate(customers),
        sparepart: delegate(parts),
        repairWiki: delegate(wikis)
    };
    for (const key of ["perangkat", "loanerDevice", "supplier", "supplierRma", "user", "applicant"]) {
        tx[key] = delegate([]);
    }
    return { client: { ...tx, $transaction: async work => work(tx) }, brands, customers, parts, wikis };
}

test("normalization previews all supported tables and applies matching changes once", async () => {
    const { client, brands, customers, parts, wikis } = normalizationFixture();
    const preview = await runNormalization({ client, dryRun: true });
    assert.equal(preview.brandsMerged, 1);
    assert.equal(preview.customersUpdated, 1);
    assert.equal(brands.length, 2);
    assert.equal(customers[0].nomor_telepon, "+62 812-3456-7890");
    assert.equal(parts[0].brand_id, 1);

    const applied = await runNormalization({ client });
    assert.deepEqual(applied, preview);
    assert.deepEqual(brands, [{ id: 2, nama: "ASUS" }]);
    assert.equal(parts[0].brand_id, 2);
    assert.equal(wikis[0].brand_id, 2);
    assert.equal(customers[0].nomor_telepon, "081234567890");
    assert.equal(customers[1].nomor_telepon, "");
    assert.equal((await runNormalization({ client, dryRun: true })).customersUpdated, 0);
});
