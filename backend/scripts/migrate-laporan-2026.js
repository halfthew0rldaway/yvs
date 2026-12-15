/**
 * Idempotent 2026 Pekayon Sales Ledger Migration & Service Ticket Reconciliation Script
 *
 * Usage:
 *   node backend/scripts/migrate-laporan-2026.js --input=/tmp/laporan-2026.json [--dry-run]
 *
 * - Ensures MySQL 8 Invoice + InvoiceItem schema columns exist safely.
 * - Reconciles service/hybrid bons against existing unmatched TiketServis by phone/name + date window.
 * - Imports pure retail bons as tipe_invoice="retail" (tiket_id=null) without polluting service tickets.
 * - Preserves original 2026 transaction dates (created_at) and HPP (total_modal / harga_modal).
 * - Idempotent via unique `nomor_bon`.
 */

const fs = require("fs");
const prisma = require("../src/config/database");

function normalizePhoneDigits(raw) {
    const digits = String(raw || "").replace(/\D/g, "");
    if (!digits || digits.length < 7) return "";
    if (digits.startsWith("62")) return "0" + digits.slice(2);
    if (digits.startsWith("8")) return "0" + digits;
    return digits;
}

function normalizeNameKey(raw) {
    return String(raw || "")
        .toLowerCase()
        .replace(/\b(bapak|bp|bpk|ibu|bu|pt|cv|mas|mbak|pak)\b/g, " ")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
}

async function ensureSchema() {
    const statements = [
        `ALTER TABLE Invoice MODIFY COLUMN tiket_id INT NULL`,
        `ALTER TABLE Invoice ADD COLUMN tipe_invoice VARCHAR(30) NOT NULL DEFAULT 'servis'`,
        `ALTER TABLE Invoice ADD COLUMN nomor_bon VARCHAR(80) NULL`,
        `ALTER TABLE Invoice ADD COLUMN customer_id INT NULL`,
        `ALTER TABLE Invoice ADD COLUMN customer_nama VARCHAR(180) NULL`,
        `ALTER TABLE Invoice ADD COLUMN customer_telepon VARCHAR(50) NULL`,
        `ALTER TABLE Invoice ADD COLUMN kasir_nama VARCHAR(120) NULL`,
        `ALTER TABLE Invoice ADD COLUMN total_modal DOUBLE NOT NULL DEFAULT 0`,
        `ALTER TABLE Invoice ADD UNIQUE INDEX Invoice_nomor_bon_key (nomor_bon)`,
        `ALTER TABLE Invoice ADD INDEX Invoice_tipe_invoice_idx (tipe_invoice)`,
        `ALTER TABLE Invoice ADD INDEX Invoice_customer_id_idx (customer_id)`,
        `ALTER TABLE Invoice ADD INDEX Invoice_created_at_idx (created_at)`,
        `CREATE TABLE IF NOT EXISTS InvoiceItem (
            id INT NOT NULL AUTO_INCREMENT,
            invoice_id INT NOT NULL,
            sparepart_id INT NULL,
            nama_item VARCHAR(255) NOT NULL,
            kategori VARCHAR(80) NULL,
            kode_barang VARCHAR(60) NULL,
            jumlah INT NOT NULL DEFAULT 1,
            harga_modal DOUBLE NOT NULL DEFAULT 0,
            harga_satuan DOUBLE NOT NULL DEFAULT 0,
            subtotal DOUBLE NOT NULL DEFAULT 0,
            supplier_nama VARCHAR(150) NULL,
            penjual_nama VARCHAR(100) NULL,
            created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
            PRIMARY KEY (id),
            INDEX InvoiceItem_invoice_id_idx (invoice_id),
            INDEX InvoiceItem_sparepart_id_idx (sparepart_id),
            INDEX InvoiceItem_kategori_idx (kategori),
            CONSTRAINT InvoiceItem_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES Invoice(id) ON DELETE CASCADE ON UPDATE CASCADE,
            CONSTRAINT InvoiceItem_sparepart_id_fkey FOREIGN KEY (sparepart_id) REFERENCES Sparepart(id) ON DELETE SET NULL ON UPDATE CASCADE
        ) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    ];
    for (const sql of statements) {
        await prisma.$executeRawUnsafe(sql).catch(() => {});
    }
}

async function main() {
    const args = process.argv.slice(2);
    const inputArg = args.find((a) => a.startsWith("--input="));
    const dryRun = args.includes("--dry-run");
    if (!inputArg) {
        console.error("Missing --input=/path/to/laporan-2026.json");
        process.exit(1);
    }
    const inputPath = inputArg.slice("--input=".length);
    const bons = JSON.parse(fs.readFileSync(inputPath, "utf8"));

    if (!dryRun) {
        await ensureSchema();
    }

    // Load existing customers, tickets (without invoice), and existing nomor_bon
    const [customers, tickets, existingBons] = await Promise.all([
        prisma.customer.findMany({
            where: { is_active: true },
            select: { id: true, nama: true, nomor_telepon: true },
        }),
        prisma.tiketServis.findMany({
            where: { invoice: null, status: { not: "dibatalkan" } },
            select: {
                id: true,
                nomor_tiket: true,
                created_at: true,
                completed_at: true,
                tgl_diambil: true,
                perangkat: {
                    select: {
                        customer_id: true,
                        customer: { select: { id: true, nama: true, nomor_telepon: true } },
                    },
                },
            },
        }),
        prisma.$queryRawUnsafe(`SELECT nomor_bon FROM Invoice WHERE nomor_bon IS NOT NULL`).catch(() => []),
    ]);

    const existingBonSet = new Set((existingBons || []).map((r) => String(r.nomor_bon)));
    const customerByPhone = new Map();
    const customerByName = new Map();
    for (const c of customers) {
        const p = normalizePhoneDigits(c.nomor_telepon);
        if (p) customerByPhone.set(p, c);
        const n = normalizeNameKey(c.nama);
        if (n.length >= 4) customerByName.set(n, c);
    }

    const ticketsByPhone = new Map();
    const ticketsByName = new Map();
    const usedTicketIds = new Set();

    for (const t of tickets) {
        const cust = t.perangkat?.customer;
        if (!cust) continue;
        const p = normalizePhoneDigits(cust.nomor_telepon);
        if (p) {
            if (!ticketsByPhone.has(p)) ticketsByPhone.set(p, []);
            ticketsByPhone.get(p).push(t);
        }
        const n = normalizeNameKey(cust.nama);
        if (n.length >= 4) {
            if (!ticketsByName.has(n)) ticketsByName.set(n, []);
            ticketsByName.get(n).push(t);
        }
    }

    function findBestTicket(bonDate, phoneKey, nameKey) {
        const bonMs = bonDate.getTime();
        const pickClosest = (candidates, maxDays) => {
            if (!candidates || candidates.length === 0) return null;
            let best = null;
            let bestDiff = Infinity;
            const maxMs = maxDays * 86400000;
            for (const t of candidates) {
                if (usedTicketIds.has(t.id)) continue;
                const refDate = t.tgl_diambil || t.completed_at || t.created_at;
                const diff = Math.abs(bonMs - new Date(refDate).getTime());
                if (diff <= maxMs && diff < bestDiff) {
                    best = t;
                    bestDiff = diff;
                }
            }
            return best;
        };

        if (phoneKey) {
            const byPhone = pickClosest(ticketsByPhone.get(phoneKey), 30);
            if (byPhone) return byPhone;
        }
        if (nameKey && nameKey.length >= 4 && nameKey !== "cash") {
            const byName = pickClosest(ticketsByName.get(nameKey), 14);
            if (byName) return byName;
        }
        return null;
    }

    const stats = {
        totalBons: bons.length,
        skippedExisting: 0,
        servisLinkedToTicket: 0,
        servisStandalone: 0,
        retailLinkedCustomer: 0,
        retailWalkIn: 0,
        totalItems: 0,
        totalRevenue: 0,
        totalModal: 0,
        errors: 0,
    };

    for (const bon of bons) {
        if (existingBonSet.has(bon.nomor_bon)) {
            stats.skippedExisting++;
            continue;
        }

        const bonDate = bon.tanggal ? new Date(bon.tanggal) : new Date("2026-06-01T10:00:00Z");
        const phoneKey = normalizePhoneDigits(bon.hp);
        const nameKey = normalizeNameKey(bon.customer_nama);
        const isCash = !bon.customer_nama || bon.customer_nama.toUpperCase() === "CASH";

        let matchedTicket = null;
        if (bon.tipe_invoice === "servis") {
            matchedTicket = findBestTicket(bonDate, phoneKey, nameKey);
            if (matchedTicket) usedTicketIds.add(matchedTicket.id);
        }

        const matchedCustomer =
            matchedTicket?.perangkat?.customer ||
            (phoneKey ? customerByPhone.get(phoneKey) : null) ||
            (!isCash && nameKey.length >= 4 ? customerByName.get(nameKey) : null) ||
            null;

        const customerNama = matchedCustomer?.nama || (isCash ? "Walk-in Cash" : bon.customer_nama);
        const customerTelepon = matchedCustomer?.nomor_telepon || (phoneKey || null);

        if (bon.tipe_invoice === "servis") {
            if (matchedTicket) stats.servisLinkedToTicket++;
            else stats.servisStandalone++;
        } else {
            if (matchedCustomer) stats.retailLinkedCustomer++;
            else stats.retailWalkIn++;
        }

        stats.totalItems += bon.items.length;
        stats.totalRevenue += bon.total_biaya;
        stats.totalModal += bon.total_modal;

        if (dryRun) continue;

        try {
            const invRes = await prisma.$executeRawUnsafe(
                `INSERT INTO Invoice (
                    tiket_id, tipe_invoice, nomor_bon, customer_id, customer_nama, customer_telepon,
                    kasir_nama, biaya_jasa, biaya_sparepart, total_modal, diskon, keterangan_diskon,
                    nominal_dp, total_biaya, status_pembayaran, metode_pembayaran, catatan, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'lunas', 'Tunai', ?, ?)`,
                matchedTicket ? matchedTicket.id : null,
                bon.tipe_invoice,
                bon.nomor_bon,
                matchedCustomer ? matchedCustomer.id : null,
                customerNama.slice(0, 180),
                customerTelepon ? customerTelepon.slice(0, 50) : null,
                bon.kasir_nama ? bon.kasir_nama.slice(0, 120) : null,
                bon.biaya_jasa,
                bon.biaya_sparepart,
                bon.total_modal,
                bon.diskon,
                bon.diskon > 0 ? "Penyesuaian Harga / Apresiasi" : null,
                bon.total_biaya,
                `Migrasi Buku Kasir Pekayon 2026 (${bon.sheet})`,
                bonDate
            );

            if (invRes > 0) {
                const [{ id: newInvoiceId }] = await prisma.$queryRawUnsafe(
                    `SELECT id FROM Invoice WHERE nomor_bon = ? LIMIT 1`,
                    bon.nomor_bon
                );
                for (const item of bon.items) {
                    await prisma.$executeRawUnsafe(
                        `INSERT INTO InvoiceItem (
                            invoice_id, nama_item, kategori, kode_barang, jumlah,
                            harga_modal, harga_satuan, subtotal, supplier_nama, penjual_nama, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        newInvoiceId,
                        item.nama_item.slice(0, 255),
                        item.kategori ? item.kategori.slice(0, 80) : null,
                        item.kode_barang ? item.kode_barang.slice(0, 60) : null,
                        item.jumlah,
                        item.harga_modal,
                        item.harga_satuan,
                        item.subtotal,
                        item.supplier_nama ? item.supplier_nama.slice(0, 150) : null,
                        item.penjual_nama ? item.penjual_nama.slice(0, 100) : null,
                        bonDate
                    );
                }
            }
        } catch (err) {
            stats.errors++;
            if (stats.errors <= 5) {
                console.error(`Error importing bon ${bon.nomor_bon}:`, err.message);
            }
        }
    }

    console.log(JSON.stringify({ dryRun, ...stats }, null, 2));
}

main()
    .catch((err) => {
        console.error(err);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
