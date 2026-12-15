const prisma = require("../config/database");
const { broadcast } = require("../utils/sse");
const { normalizeSerialNumber, normalizePhone, normalizeCourier, normalizeText } = require("../utils/normalize");
const { hasPermission } = require("../services/authorization.service");

function stripRmaHpp(rma, req) {
    if (!rma || req?.authorization?.is_super_admin || hasPermission(req?.authorization, "inventory.manage")) {
        return rma;
    }
    const cleanPart = (p) => {
        if (!p || typeof p !== "object") return p;
        const { harga_beli, ...rest } = p;
        return rest;
    };
    return {
        ...rma,
        sparepart: cleanPart(rma.sparepart),
        tiket: rma.tiket
            ? {
                  ...rma.tiket,
                  penggunaan_sparepart: Array.isArray(rma.tiket.penggunaan_sparepart)
                      ? rma.tiket.penggunaan_sparepart.map((u) => ({ ...u, sparepart: cleanPart(u.sparepart) }))
                      : rma.tiket.penggunaan_sparepart
              }
            : rma.tiket
    };
}

// Mengambil seluruh klaim RMA garansi distributor
async function getAll(req, res) {
    try {
        const { status, search, supplier } = req.query;
        const where = {};

        if (status && status !== "all") {
            where.status = status;
        }

        if (supplier && supplier !== "all") {
            where.supplier_nama = { contains: supplier };
        }

        if (search && search.trim() !== "") {
            const q = search.trim();
            where.OR = [
                { nomor_rma: { contains: q } },
                { supplier_nama: { contains: q } },
                { nomor_faktur: { contains: q } },
                { resi_pengiriman: { contains: q } },
                { alasan_rusak: { contains: q } },
                { customer_nama: { contains: q } },
                { perangkat_nama: { contains: q } },
                { serial_number_lama: { contains: q } },
                { serial_number_baru: { contains: q } },
                { sparepart: { nama: { contains: q } } },
                { tiket: { nomor_tiket: { contains: q } } }
            ];
        }

        const rmaList = await prisma.supplierRma.findMany({
            where,
            include: {
                sparepart: {
                    include: { brand: true, supplier: true }
                },
                supplier: true,
                tiket: {
                    include: {
                        perangkat: {
                            include: { customer: true }
                        },
                        penggunaan_sparepart: {
                            include: { sparepart: true }
                        }
                    }
                }
            },
            orderBy: { created_at: "desc" }
        });

        res.json(rmaList.map((r) => stripRmaHpp(r, req)));
    } catch (err) {
        console.error("Gagal mengambil data klaim RMA:", err);
        res.status(500).json({ message: "Gagal mengambil data klaim RMA" });
    }
}

// Statistik ringkasan RMA
async function getStats(req, res) {
    try {
        const [
            total,
            diajukan,
            dikirim,
            disetujui_ganti,
            disetujui_refund,
            ditolak
        ] = await Promise.all([
            prisma.supplierRma.count(),
            prisma.supplierRma.count({ where: { status: "diajukan" } }),
            prisma.supplierRma.count({ where: { status: "dikirim" } }),
            prisma.supplierRma.count({ where: { status: "disetujui_ganti" } }),
            prisma.supplierRma.count({ where: { status: "disetujui_refund" } }),
            prisma.supplierRma.count({ where: { status: "ditolak" } }),
        ]);

        res.json({
            total,
            diajukan,
            dikirim,
            disetujui_ganti,
            disetujui_refund,
            ditolak,
            selesai: disetujui_ganti + disetujui_refund
        });
    } catch (err) {
        console.error("Gagal mengambil statistik RMA:", err);
        res.status(500).json({ message: "Gagal mengambil statistik RMA" });
    }
}

// Ambil detail RMA spesifik
async function getById(req, res) {
    try {
        const rmaId = parseInt(req.params.id, 10);
        if (Number.isNaN(rmaId) || rmaId < 1) {
            return res.status(400).json({ message: "ID RMA tidak valid" });
        }
        const rma = await prisma.supplierRma.findUnique({
            where: { id: rmaId },
            include: {
                sparepart: { include: { brand: true, supplier: true } },
                supplier: true,
                tiket: {
                    include: {
                        perangkat: { include: { customer: true } },
                        teknisi: { select: { id: true, nama: true } },
                        penggunaan_sparepart: { include: { sparepart: true } }
                    }
                }
            }
        });

        if (!rma) {
            return res.status(404).json({ message: "Data klaim RMA tidak ditemukan" });
        }

        res.json(stripRmaHpp(rma, req));
    } catch (err) {
        console.error("Gagal mengambil detail RMA:", err);
        res.status(500).json({ message: "Gagal mengambil detail RMA" });
    }
}

// Buat klaim RMA baru
async function create(req, res) {
    try {
        const {
            sparepart_id,
            supplier_id,
            tipe_sumber,
            customer_nama,
            customer_kontak,
            perangkat_nama,
            supplier_nama,
            nomor_faktur,
            serial_number_lama,
            serial_number_baru,
            kebijakan_garansi,
            tgl_pembelian_distri,
            tgl_penjualan_customer,
            kondisi_fisik_valid,
            bantuan_klaim_toko,
            biaya_ongkir_ditanggung,
            jumlah,
            alasan_rusak,
            foto_kondisi,
            resi_pengiriman,
            kurir_pengiriman,
            ongkir,
            tiket_id
        } = req.body;

        if (!sparepart_id || !supplier_nama || !alasan_rusak) {
            return res.status(400).json({
                message: "Suku cadang, nama supplier/distributor, dan alasan kerusakan wajib diisi"
            });
        }

        const sparepart = await prisma.sparepart.findUnique({
            where: { id: parseInt(sparepart_id) }
        });
        if (!sparepart) {
            return res.status(404).json({ message: "Suku cadang tidak ditemukan" });
        }

        // Jika terhubung ke tiket servis, ambil info customer dan perangkat jika belum diset manual
        let resolvedCustomer = customer_nama || null;
        let resolvedKontak = customer_kontak || null;
        let resolvedPerangkat = perangkat_nama || null;
        let resolvedTglJual = tgl_penjualan_customer ? new Date(tgl_penjualan_customer) : null;

        if (tiket_id) {
            const ticket = await prisma.tiketServis.findUnique({
                where: { id: parseInt(tiket_id) },
                include: {
                    perangkat: {
                        include: { customer: true }
                    }
                }
            });
            if (ticket) {
                if (!resolvedCustomer && ticket.perangkat?.customer?.nama) {
                    resolvedCustomer = ticket.perangkat.customer.nama;
                }
                if (!resolvedKontak && ticket.perangkat?.customer?.nomor_telepon) {
                    resolvedKontak = ticket.perangkat.customer.nomor_telepon;
                }
                if (!resolvedPerangkat && ticket.perangkat) {
                    resolvedPerangkat = `${ticket.perangkat.merek || ticket.perangkat.jenis_perangkat || 'Unit'} ${ticket.perangkat.model || ''}`.trim();
                }
                if (!resolvedTglJual) {
                    resolvedTglJual = ticket.created_at;
                }
            }
        }

        // Generate nomor RMA unik & robust: RMA-YYYYMM-XXXX
        const now = new Date();
        const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
        const latestRma = await prisma.supplierRma.findFirst({
            where: { nomor_rma: { startsWith: `RMA-${yearMonth}-` } },
            orderBy: { id: "desc" }
        });
        let nextNum = 1;
        if (latestRma && latestRma.nomor_rma) {
            const parts = latestRma.nomor_rma.split("-");
            const lastSeq = parseInt(parts[parts.length - 1], 10);
            if (!isNaN(lastSeq)) nextNum = lastSeq + 1;
        }
        const nomor_rma = `RMA-${yearMonth}-${String(nextNum).padStart(4, "0")}`;

        const initialStatus = resi_pengiriman ? "dikirim" : "diajukan";
        const qtyKlaim = parseInt(jumlah) || 1;

        // Hanya kurangi stok gudang secara atomik jika sumber klaim memang stok_toko (bukan retail_customer / tiket_user)
        const resolvedTipeSumber = tipe_sumber || (tiket_id ? "tiket_user" : "stok_toko");
        const rma = await prisma.$transaction(async (tx) => {
            if (resolvedTipeSumber === "stok_toko") {
                const deducted = await tx.sparepart.updateMany({
                    where: { id: sparepart.id, stok: { gte: qtyKlaim } },
                    data: { stok: { decrement: qtyKlaim } }
                });
                if (deducted.count === 0) {
                    const err = new Error(`Stok sparepart tidak mencukupi untuk klaim RMA (butuh ${qtyKlaim})`);
                    err.statusCode = 400;
                    throw err;
                }
            }

            return await tx.supplierRma.create({
                data: {
                    nomor_rma,
                    sparepart_id: sparepart.id,
                    supplier_id: supplier_id ? parseInt(supplier_id) : (sparepart.supplier_id || null),
                    tipe_sumber: resolvedTipeSumber,
                    customer_nama: resolvedCustomer,
                    customer_kontak: resolvedKontak ? normalizePhone(resolvedKontak) : null,
                    perangkat_nama: resolvedPerangkat,
                    supplier_nama: normalizeText(supplier_nama),
                    nomor_faktur: nomor_faktur ? nomor_faktur.trim() : null,
                    serial_number_lama: normalizeSerialNumber(serial_number_lama),
                    serial_number_baru: normalizeSerialNumber(serial_number_baru),
                    kebijakan_garansi: kebijakan_garansi || sparepart.sistem_perhitungan_garansi || "sejak_nota_customer",
                    tgl_pembelian_distri: tgl_pembelian_distri ? new Date(tgl_pembelian_distri) : null,
                    tgl_penjualan_customer: resolvedTglJual,
                    kondisi_fisik_valid: kondisi_fisik_valid !== undefined ? Boolean(kondisi_fisik_valid) : true,
                    bantuan_klaim_toko: bantuan_klaim_toko !== undefined ? Boolean(bantuan_klaim_toko) : true,
                    biaya_ongkir_ditanggung: biaya_ongkir_ditanggung || "toko",
                    jumlah: qtyKlaim,
                    alasan_rusak: alasan_rusak.trim(),
                    foto_kondisi: foto_kondisi ? JSON.stringify(foto_kondisi) : null,
                    status: initialStatus,
                    resi_pengiriman: resi_pengiriman ? resi_pengiriman.trim().toUpperCase() : null,
                    kurir_pengiriman: kurir_pengiriman ? normalizeCourier(kurir_pengiriman) : null,
                    ongkir: parseFloat(ongkir || 0),
                    tiket_id: tiket_id ? parseInt(tiket_id) : null,
                    created_by_nama: req.user.nama
                },
                include: {
                    sparepart: { include: { brand: true } },
                    tiket: {
                        include: {
                            perangkat: { include: { customer: true } }
                        }
                    }
                }
            });
        });

        // Audit Log
        await prisma.activityLog.create({
            data: {
                user_id: req.user.id,
                user_nama: req.user.nama,
                action: "Pengajuan Klaim RMA Distributor",
                entity: `No: ${rma.nomor_rma} | Part: ${sparepart.nama} | Sumber: ${rma.tipe_sumber === 'tiket_user' ? 'Tiket Servis' : 'Stok Toko'} | Distri: ${rma.supplier_nama}`
            }
        });

        const managers = await prisma.user.findMany({
            where: {
                id: { not: req.user.id },
                is_active: true,
                OR: [
                    { is_super_admin: true },
                    { user_roles: { some: { role: { permissions: { some: { permission: { code: "suppliers.manage" } } } } } } }
                ]
            },
            select: { id: true }
        });
        if (managers.length) await prisma.notification.createMany({
            data: managers.map(manager => ({
                user_id: manager.id,
                sender_id: req.user.id,
                sender_nama: req.user.nama,
                tipe: "restock_sparepart",
                judul: `Klaim RMA Sparepart Baru: ${rma.nomor_rma}`,
                pesan: `${req.user.nama} mengajukan retur garansi sparepart "${sparepart.nama}" ke distributor "${rma.supplier_nama}". Alasan: ${rma.alasan_rusak}`,
                link: "/rma"
            }))
        });

        res.status(201).json(stripRmaHpp(rma, req));
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ message: err.message });
        }
        console.error("Gagal mengajukan klaim RMA:", err);
        res.status(500).json({ message: "Gagal mengajukan klaim RMA" });
    }
}

// Update status & penyelesaian RMA
async function update(req, res) {
    try {
        const { id } = req.params;
        const {
            supplier_nama,
            nomor_faktur,
            serial_number_lama,
            serial_number_baru,
            kebijakan_garansi,
            tgl_pembelian_distri,
            tgl_penjualan_customer,
            kondisi_fisik_valid,
            bantuan_klaim_toko,
            biaya_ongkir_ditanggung,
            customer_nama,
            customer_kontak,
            perangkat_nama,
            jumlah,
            alasan_rusak,
            status,
            resi_pengiriman,
            kurir_pengiriman,
            ongkir,
            solusi_distributor,
            catatan_distributor,
            restock_otomatis
        } = req.body;

        const rmaId = parseInt(id, 10);
        if (Number.isNaN(rmaId) || rmaId < 1) {
            return res.status(400).json({ message: "ID RMA tidak valid" });
        }

        const existingRma = await prisma.supplierRma.findUnique({
            where: { id: rmaId },
            include: { sparepart: true }
        });

        if (!existingRma) {
            return res.status(404).json({ message: "Data klaim RMA tidak ditemukan" });
        }

        const isFinishing = ["disetujui_ganti", "disetujui_refund", "ditolak"].includes(status);
        const tgl_selesai = isFinishing ? (existingRma.tgl_selesai || new Date()) : null;

        const updated = await prisma.$transaction(async (tx) => {
            let shouldRestock = false;
            if (status === "disetujui_ganti" && restock_otomatis) {
                const claimed = await tx.supplierRma.updateMany({
                    where: { id: rmaId, status: { not: "disetujui_ganti" } },
                    data: { status: "disetujui_ganti", tgl_selesai }
                });
                shouldRestock = claimed.count > 0;
            }

            const updatedRma = await tx.supplierRma.update({
                where: { id: rmaId },
                data: {
                    ...(supplier_nama && { supplier_nama: supplier_nama.trim() }),
                    nomor_faktur: nomor_faktur !== undefined ? nomor_faktur : undefined,
                    serial_number_lama: serial_number_lama !== undefined ? serial_number_lama : undefined,
                    serial_number_baru: serial_number_baru !== undefined ? serial_number_baru : undefined,
                    kebijakan_garansi: kebijakan_garansi !== undefined ? kebijakan_garansi : undefined,
                    tgl_pembelian_distri: tgl_pembelian_distri !== undefined ? (tgl_pembelian_distri ? new Date(tgl_pembelian_distri) : null) : undefined,
                    tgl_penjualan_customer: tgl_penjualan_customer !== undefined ? (tgl_penjualan_customer ? new Date(tgl_penjualan_customer) : null) : undefined,
                    kondisi_fisik_valid: kondisi_fisik_valid !== undefined ? Boolean(kondisi_fisik_valid) : undefined,
                    bantuan_klaim_toko: bantuan_klaim_toko !== undefined ? Boolean(bantuan_klaim_toko) : undefined,
                    biaya_ongkir_ditanggung: biaya_ongkir_ditanggung !== undefined ? biaya_ongkir_ditanggung : undefined,
                    customer_nama: customer_nama !== undefined ? customer_nama : undefined,
                    customer_kontak: customer_kontak !== undefined ? customer_kontak : undefined,
                    perangkat_nama: perangkat_nama !== undefined ? perangkat_nama : undefined,
                    jumlah: jumlah ? parseInt(jumlah) : undefined,
                    alasan_rusak: alasan_rusak !== undefined ? alasan_rusak : undefined,
                    status: status !== undefined ? status : undefined,
                    resi_pengiriman: resi_pengiriman !== undefined ? resi_pengiriman : undefined,
                    kurir_pengiriman: kurir_pengiriman !== undefined ? kurir_pengiriman : undefined,
                    ongkir: ongkir !== undefined ? parseFloat(ongkir) : undefined,
                    solusi_distributor: solusi_distributor !== undefined ? solusi_distributor : undefined,
                    catatan_distributor: catatan_distributor !== undefined ? catatan_distributor : undefined,
                    tgl_selesai
                },
                include: {
                    sparepart: { include: { brand: true } },
                    tiket: {
                        include: {
                            perangkat: { include: { customer: true } }
                        }
                    }
                }
            });

            if (shouldRestock) {
                await tx.sparepart.update({
                    where: { id: existingRma.sparepart_id },
                    data: { stok: { increment: existingRma.jumlah } }
                });
                await tx.restockLog.create({
                    data: {
                        sparepart_id: existingRma.sparepart_id,
                        supplier_nama: supplier_nama || existingRma.supplier_nama,
                        jumlah_masuk: existingRma.jumlah,
                        harga_beli_pcs: existingRma.sparepart?.harga_beli || 0,
                        nomor_faktur: existingRma.nomor_rma,
                        catatan: `Penggantian garansi distributor (Klaim RMA: ${existingRma.nomor_rma}${serial_number_baru ? ` | SN Baru: ${serial_number_baru}` : ''})`,
                        user_id: req.user.id,
                        user_nama: req.user.nama
                    }
                });
            }

            return updatedRma;
        });

        // Audit Log
        await prisma.activityLog.create({
            data: {
                user_id: req.user.id,
                user_nama: req.user.nama,
                action: "Update Klaim RMA Distributor",
                entity: `No: ${existingRma.nomor_rma} | Status Baru: ${status || existingRma.status} | Solusi: ${solusi_distributor || "-"} | SN Pengganti: ${serial_number_baru || "-"}`
            }
        });

        res.json(stripRmaHpp(updated, req));
    } catch (err) {
        console.error("Gagal memperbarui klaim RMA:", err);
        res.status(500).json({ message: "Gagal memperbarui klaim RMA" });
    }
}

// Hapus klaim RMA jika masih draft/diajukan
async function remove(req, res) {
    try {
        const rmaId = parseInt(req.params.id, 10);
        if (Number.isNaN(rmaId) || rmaId < 1) {
            return res.status(400).json({ message: "ID RMA tidak valid" });
        }

        const deletedRma = await prisma.$transaction(async (tx) => {
            const rma = await tx.supplierRma.findUnique({ where: { id: rmaId } });
            if (!rma) {
                const err = new Error("Data klaim RMA tidak ditemukan");
                err.statusCode = 404;
                throw err;
            }
            if (rma.status !== "diajukan") {
                const err = new Error("Hanya klaim RMA berstatus 'diajukan' yang dapat dibatalkan/dihapus.");
                err.statusCode = 400;
                throw err;
            }

            const removed = await tx.supplierRma.deleteMany({
                where: { id: rmaId, status: "diajukan" }
            });
            if (removed.count === 0) {
                const err = new Error("Klaim RMA tidak dapat dihapus karena statusnya telah berubah.");
                err.statusCode = 409;
                throw err;
            }

            if (rma.tipe_sumber === "stok_toko" && rma.sparepart_id && rma.jumlah > 0) {
                await tx.sparepart.update({
                    where: { id: rma.sparepart_id },
                    data: { stok: { increment: rma.jumlah } }
                });
            }

            return rma;
        });

        await prisma.activityLog.create({
            data: {
                user_id: req.user.id,
                user_nama: req.user.nama,
                action: "Hapus Klaim RMA",
                entity: `No: ${deletedRma.nomor_rma}`
            }
        });

        res.json({ message: "Klaim RMA berhasil dihapus" });
    } catch (err) {
        if (err.statusCode) {
            return res.status(err.statusCode).json({ message: err.message });
        }
        console.error("Gagal menghapus klaim RMA:", err);
        res.status(500).json({ message: "Gagal menghapus klaim RMA" });
    }
}

module.exports = {
    getAll,
    getStats,
    getById,
    create,
    update,
    remove
};

