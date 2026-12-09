const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const prisma = require("../src/config/database");
const normalizeModelData = require("../src/utils/normalizeModelData");

const models = [
    ["Customer", "Customers", "customers"],
    ["Perangkat", "Perangkats", "perangkats"],
    ["Sparepart", "Spareparts", "spareparts"],
    ["LoanerDevice", "Loaners", "loaners"],
    ["RepairWiki", "Wikis", "wikis"],
    ["Supplier", "Suppliers", "suppliers"],
    ["SupplierRma", "Rma", "rma"],
    ["User", "Users", "users"],
    ["Applicant", "Applicants", "applicants"]
];

async function normalizeRows(client, dryRun) {
    const stats = { brandsUpdated: 0, brandsMerged: 0 };
    const brands = await client.brand.findMany({ orderBy: { id: "asc" } });
    stats.totalBrandsChecked = brands.length;
    const brandGroups = new Map();

    for (const brand of brands) {
        const { nama } = normalizeModelData("Brand", brand);
        if (!brandGroups.has(nama)) brandGroups.set(nama, []);
        brandGroups.get(nama).push(brand);
    }

    for (const [nama, group] of brandGroups) {
        const canonical = group.find(brand => brand.nama === nama) ?? group[0];
        for (const brand of group) {
            if (brand.id === canonical.id) continue;
            if (!dryRun) {
                const where = { brand_id: brand.id };
                const data = { brand_id: canonical.id };
                await client.sparepart.updateMany({ where, data });
                await client.repairWiki.updateMany({ where, data });
                await client.brand.delete({ where: { id: brand.id } });
            }
            stats.brandsMerged++;
        }
        if (canonical.nama !== nama) {
            if (!dryRun) await client.brand.update({ where: { id: canonical.id }, data: { nama } });
            stats.brandsUpdated++;
        }
    }

    for (const [model, label, key] of models) {
        const delegate = client[model[0].toLowerCase() + model.slice(1)];
        const rows = await delegate.findMany();
        stats[`total${label}Checked`] = rows.length;
        stats[`${key}Updated`] = 0;

        for (const row of rows) {
            const normalized = normalizeModelData(model, row);
            const changes = Object.entries(normalized).filter(([field, value]) => value !== row[field]);
            if (!changes.length) continue;
            if (!dryRun) {
                await delegate.update({ where: { id: row.id }, data: Object.fromEntries(changes) });
            }
            stats[`${key}Updated`]++;
        }
    }

    return stats;
}

async function runNormalization({ client = prisma, dryRun = false } = {}) {
    if (dryRun) return normalizeRows(client, true);
    return client.$transaction(tx => normalizeRows(tx, false), { timeout: 120_000 });
}

if (require.main === module) {
    runNormalization({ dryRun: process.argv.includes("--dry-run") })
        .then(result => console.log(result))
        .catch(error => {
            console.error("Gagal menjalankan normalisasi:", error.message);
            process.exitCode = 1;
        })
        .finally(() => prisma.$disconnect());
}

module.exports = runNormalization;
