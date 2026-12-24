const prisma = require("../config/database");
const { broadcast } = require("../utils/sse");
const { hasPermission } = require("../services/authorization.service");

const VALID_STATUSES = ["masuk_lelang", "qc_refurbish", "siap_jual", "terjual", "kanibal_part"];

function canViewHpp(req) {
    return Boolean(req?.authorization?.is_super_admin || hasPermission(req?.authorization, "inventory.manage"));
}

function maskUnitHpp(unit, req) {
    if (!unit || canViewHpp(req)) return unit;
    const { harga_beli_lelang, biaya_part_upgrade, biaya_jasa_internal, total_hpp, ...rest } = unit;
    return rest;
}

async function generateUnitCode(tx) {
    const now = new Date();
    const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const prefix = `LBG-${ym}-`;
    const latest = await tx.refurbishUnit.findFirst({
        where: { kode_unit: { startsWith: prefix } },
        orderBy: { kode_unit: "desc" },
        select: { kode_unit: true },
    });
    let seq = 1;
    if (latest?.kode_unit) {
        const last = parseInt(latest.kode_unit.split("-").pop(), 10);
        if (!Number.isNaN(last)) seq = last + 1;
    }
    return `${prefix}${String(seq).padStart(3, "0")}`;
}

async function listUnits(req, res) {
    try {
        const { status, search } = req.query;
        const where = {};
        if (status && status !== "all" && VALID_STATUSES.includes(status)) where.status = status;
        if (search && String(search).trim()) {
            const q = String(search).trim();
            where.OR = [
                { kode_unit: { contains: q } },
                { merek: { contains: q } },
                { model: { contains: q } },
                { batch_lelang: { contains: q } },
                { serial_number: { contains: q } },
                { spesifikasi: { contains: q } },
            ];
        }

        const rows = await prisma.refurbishUnit.findMany({
            where,
            orderBy: [{ created_at: "desc" }, { id: "desc" }],
            take: 300,
        });

        const showHpp = canViewHpp(req);
        const summary = {
            totalUnit: rows.length,
            siapJual: rows.filter((u) => u.status === "siap_jual").length,
            dalamProses: rows.filter((u) => ["masuk_lelang", "qc_refurbish"].includes(u.status)).length,
            terjual: rows.filter((u) => u.status === "terjual").length,
            potensiJualSiap: rows.filter((u) => u.status === "siap_jual").reduce((s, u) => s + (u.harga_jual_target || 0), 0),
            ...(showHpp ? {
                totalInvestasiHpp: rows.filter((u) => u.status !== "terjual").reduce((s, u) => s + (u.total_hpp || 0), 0),
                realizedProfit: rows.filter((u) => u.status === "terjual").reduce((s, u) => s + ((u.harga_terjual || 0) - (u.total_hpp || 0)), 0),
            } : {}),
        };

        return res.json({ data: rows.map((u) => maskUnitHpp(u, req)), summary });
    } catch (error) {
        return res.status(500).json({ message: "Gagal memuat daftar unit lelang/refurbish", error: error.message });
    }
}

async function createUnit(req, res) {
    try {
        const b = req.body || {};
        const merek = String(b.merek || "").trim().slice(0, 80);
        const model = String(b.model || "").trim().slice(0, 150);
        if (!merek || !model) return res.status(400).json({ message: "Merek dan model unit wajib diisi" });

        const hargaBeli = Math.max(0, parseInt(b.harga_beli_lelang, 10) || 0);
        const biayaPart = Math.max(0, parseInt(b.biaya_part_upgrade, 10) || 0);
        const biayaJasa = Math.max(0, parseInt(b.biaya_jasa_internal, 10) || 0);
        const totalHpp = hargaBeli + biayaPart + biayaJasa;
        const hargaJualTarget = Math.max(0, parseInt(b.harga_jual_target, 10) || 0);
        const status = VALID_STATUSES.includes(b.status) ? b.status : "masuk_lelang";

        const created = await prisma.$transaction(async (tx) => {
            const kode_unit = await generateUnitCode(tx);
            return tx.refurbishUnit.create({
                data: {
                    kode_unit,
                    batch_lelang: b.batch_lelang ? String(b.batch_lelang).trim().slice(0, 120) : null,
                    jenis_perangkat: b.jenis_perangkat ? String(b.jenis_perangkat).trim().slice(0, 60) : "Laptop",
                    merek,
                    model,
                    serial_number: b.serial_number ? String(b.serial_number).trim().toUpperCase().slice(0, 100) : null,
                    spesifikasi: b.spesifikasi ? String(b.spesifikasi).trim().slice(0, 2000) : null,
                    kondisi_awal: b.kondisi_awal ? String(b.kondisi_awal).trim().slice(0, 2000) : null,
                    harga_beli_lelang: hargaBeli,
                    biaya_part_upgrade: biayaPart,
                    biaya_jasa_internal: biayaJasa,
                    total_hpp: totalHpp,
                    harga_jual_target: hargaJualTarget,
                    status,
                    teknisi_id: req.user?.id || null,
                    teknisi_nama: b.teknisi_nama ? String(b.teknisi_nama).trim().slice(0, 150) : (req.user?.nama || null),
                    catatan: b.catatan ? String(b.catatan).trim().slice(0, 2000) : null,
                },
            });
        });

        broadcast("dashboard:refresh");
        return res.status(201).json({ message: `Unit lelang ${created.kode_unit} berhasil ditambahkan`, data: maskUnitHpp(created, req) });
    } catch (error) {
        return res.status(500).json({ message: "Gagal menambahkan unit lelang", error: error.message });
    }
}

async function updateUnit(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: "ID unit tidak valid" });
        const existing = await prisma.refurbishUnit.findUnique({ where: { id } });
        if (!existing) return res.status(404).json({ message: "Unit lelang tidak ditemukan" });

        const b = req.body || {};
        const harga_beli_lelang = b.harga_beli_lelang !== undefined ? Math.max(0, parseInt(b.harga_beli_lelang, 10) || 0) : existing.harga_beli_lelang;
        const biaya_part_upgrade = b.biaya_part_upgrade !== undefined ? Math.max(0, parseInt(b.biaya_part_upgrade, 10) || 0) : existing.biaya_part_upgrade;
        const biaya_jasa_internal = b.biaya_jasa_internal !== undefined ? Math.max(0, parseInt(b.biaya_jasa_internal, 10) || 0) : existing.biaya_jasa_internal;
        const total_hpp = harga_beli_lelang + biaya_part_upgrade + biaya_jasa_internal;

        const updated = await prisma.refurbishUnit.update({
            where: { id },
            data: {
                batch_lelang: b.batch_lelang !== undefined ? (String(b.batch_lelang || "").trim().slice(0, 120) || null) : undefined,
                jenis_perangkat: b.jenis_perangkat !== undefined ? String(b.jenis_perangkat).trim().slice(0, 60) : undefined,
                merek: b.merek !== undefined ? String(b.merek).trim().slice(0, 80) : undefined,
                model: b.model !== undefined ? String(b.model).trim().slice(0, 150) : undefined,
                serial_number: b.serial_number !== undefined ? (String(b.serial_number || "").trim().toUpperCase().slice(0, 100) || null) : undefined,
                spesifikasi: b.spesifikasi !== undefined ? (String(b.spesifikasi || "").trim().slice(0, 2000) || null) : undefined,
                kondisi_awal: b.kondisi_awal !== undefined ? (String(b.kondisi_awal || "").trim().slice(0, 2000) || null) : undefined,
                harga_beli_lelang,
                biaya_part_upgrade,
                biaya_jasa_internal,
                total_hpp,
                harga_jual_target: b.harga_jual_target !== undefined ? Math.max(0, parseInt(b.harga_jual_target, 10) || 0) : undefined,
                status: b.status && VALID_STATUSES.includes(b.status) && existing.status !== "terjual" ? b.status : undefined,
                teknisi_nama: b.teknisi_nama !== undefined ? (String(b.teknisi_nama || "").trim().slice(0, 150) || null) : undefined,
                catatan: b.catatan !== undefined ? (String(b.catatan || "").trim().slice(0, 2000) || null) : undefined,
            },
        });

        return res.json({ message: "Data unit lelang berhasil diperbarui", data: maskUnitHpp(updated, req) });
    } catch (error) {
        return res.status(500).json({ message: "Gagal memperbarui unit lelang", error: error.message });
    }
}

// 1-Klik Jual Unit Lelang -> Terbitkan Invoice Retail POS + Catat Profit Bersih
async function sellUnitToPos(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: "ID unit tidak valid" });

        const hargaTerjual = parseInt(req.body?.harga_terjual, 10);
        if (Number.isNaN(hargaTerjual) || hargaTerjual <= 0) {
            return res.status(400).json({ message: "Harga jual final wajib diisi (> 0)" });
        }
        const customerNama = String(req.body?.customer_nama || "Walk-in Cash").trim().slice(0, 180);
        const customerPhone = req.body?.customer_telepon ? String(req.body.customer_telepon).trim().slice(0, 50) : null;
        const metode = String(req.body?.metode_pembayaran || "Transfer Bank").trim().slice(0, 50);

        const result = await prisma.$transaction(async (tx) => {
            const unit = await tx.refurbishUnit.findUnique({ where: { id } });
            if (!unit) throw Object.assign(new Error("Unit tidak ditemukan"), { status: 404 });
            if (unit.status === "terjual") throw Object.assign(new Error("Unit ini sudah terjual sebelumnya"), { status: 409 });

            const now = new Date();
            const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
            const suffix = `${String(now.getDate()).padStart(2, "0")}${Math.floor(10 + Math.random() * 89)}`;
            const nomor_bon = `POS-${ym}-U${unit.id}${suffix}`;

            const invoice = await tx.invoice.create({
                data: {
                    tipe_invoice: "retail",
                    nomor_bon,
                    customer_nama: customerNama,
                    customer_telepon: customerPhone,
                    kasir_nama: req.user?.nama || "Kasir",
                    biaya_jasa: 0,
                    biaya_sparepart: hargaTerjual,
                    total_modal: unit.total_hpp,
                    diskon: 0,
                    nominal_dp: 0,
                    total_biaya: hargaTerjual,
                    status_pembayaran: "lunas",
                    metode_pembayaran: metode,
                    catatan: `Penjualan Unit Refurbish/Lelang ${unit.kode_unit} (${unit.merek} ${unit.model}${unit.serial_number ? ` · SN: ${unit.serial_number}` : ""})`,
                    items: {
                        create: [
                            {
                                nama_item: `${unit.jenis_perangkat} ${unit.merek} ${unit.model} [${unit.kode_unit}]`,
                                kategori: "UNIT REFURBISH",
                                kode_barang: unit.kode_unit,
                                jumlah: 1,
                                harga_modal: unit.total_hpp,
                                harga_satuan: hargaTerjual,
                                subtotal: hargaTerjual,
                                penjual_nama: req.user?.nama || "Kasir",
                            },
                        ],
                    },
                },
            });

            const updatedUnit = await tx.refurbishUnit.update({
                where: { id },
                data: {
                    status: "terjual",
                    harga_terjual: hargaTerjual,
                    invoice_id: invoice.id,
                },
            });

            await tx.activityLog.create({
                data: {
                    user_id: req.user?.id || null,
                    user_nama: req.user?.nama || "Kasir",
                    action: `Jual Unit Lelang ${unit.kode_unit} ke ${customerNama} senilai Rp ${hargaTerjual.toLocaleString("id-ID")} (Nota ${nomor_bon})`,
                    entity: "refurbish",
                    entity_id: unit.id,
                },
            });

            return { unit: updatedUnit, invoice };
        });

        broadcast("invoice:created", { id: result.invoice.id, tipe_invoice: "retail" });
        broadcast("dashboard:refresh");
        return res.status(201).json({
            message: `Unit ${result.unit.kode_unit} berhasil terjual! Nota POS ${result.invoice.nomor_bon} telah diterbitkan.`,
            data: { unit: maskUnitHpp(result.unit, req), invoice_id: result.invoice.id, nomor_bon: result.invoice.nomor_bon },
        });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        return res.status(500).json({ message: "Gagal memproses penjualan unit lelang", error: error.message });
    }
}

module.exports = { listUnits, createUnit, updateUnit, sellUnitToPos };
