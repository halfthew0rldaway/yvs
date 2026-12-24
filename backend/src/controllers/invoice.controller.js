const prisma = require("../config/database");
const { parsePagination, buildPaginationResponse } = require("../utils/pagination");
const { broadcast } = require("../utils/sse");
const {
    normalizePromoCode,
    evaluatePromotionEligibility,
    calculatePromotionDiscount,
} = require("../utils/promotionMath");
const { hasCustomerRedeemedPromo } = require("./marketing.controller");
const { hasPermission } = require("../services/authorization.service");
const { normalizePhone } = require("../utils/normalize");

const PROMO_SELECT = {
    id: true,
    kode_promo: true,
    nama_promo: true,
    tipe_diskon: true,
    nilai_diskon: true,
    cakupan_diskon: true,
    saluran_promosi: true,
};

const SPAREPART_SAFE_SELECT = {
    id: true,
    nama: true,
    kategori: true,
    sub_kategori: true,
    lokasi_rak: true,
    stok: true,
    harga: true,
    brand_id: true,
    supplier_id: true,
};

function createHttpError(status, message, code) {
    const err = new Error(message);
    err.status = status;
    err.code = code;
    return err;
}

function canViewInvoiceHpp(req) {
    return Boolean(req?.authorization?.is_super_admin || hasPermission(req?.authorization, "inventory.manage"));
}

function stripInvoiceHpp(inv, req) {
    if (!inv || canViewInvoiceHpp(req)) return inv;
    const { total_modal, ...rest } = inv;
    return {
        ...rest,
        items: Array.isArray(inv.items)
            ? inv.items.map(({ harga_modal, ...itemRest }) => itemRest)
            : inv.items,
    };
}

// Mengambil seluruh invoice (mendukung filter Servis & Retail POS)
async function getAll(req, res) {
    try {
        const { search, startDate, endDate, tipe } = req.query;
        const { isPaginated, page, limit, skip } = parsePagination(req.query);
        const where = {};

        if (tipe && ["servis", "retail"].includes(String(tipe).toLowerCase())) {
            where.tipe_invoice = String(tipe).toLowerCase();
        }

        if (startDate || endDate) {
            where.created_at = {};
            if (startDate) where.created_at.gte = new Date(startDate);
            if (endDate) {
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                where.created_at.lte = end;
            }
        }

        if (search) {
            where.OR = [
                { nomor_bon: { contains: search } },
                { customer_nama: { contains: search } },
                { customer_telepon: { contains: search } },
                { customer: { nama: { contains: search } } },
                { tiket: { nomor_tiket: { contains: search } } },
                { tiket: { perangkat: { customer: { nama: { contains: search } } } } },
                { items: { some: { nama_item: { contains: search } } } },
            ];
        }

        const include = {
            promotion: { select: PROMO_SELECT },
            customer: { select: { id: true, nama: true, nomor_telepon: true, alamat: true } },
            items: {
                orderBy: { id: "asc" },
                take: 25,
            },
            tiket: {
                include: {
                    perangkat: { include: { customer: true } },
                    teknisi: { select: { id: true, nama: true } },
                },
            },
        };

        const orderBy = [{ created_at: "desc" }, { id: "desc" }];

        if (!isPaginated) {
            const invoices = await prisma.invoice.findMany({
                where,
                include,
                orderBy,
                take: 100, // Safety cap to prevent unconstrained query exhaustion
            });
            return res.json(invoices.map((inv) => stripInvoiceHpp(inv, req)));
        }

        const [total, invoices] = await Promise.all([
            prisma.invoice.count({ where }),
            prisma.invoice.findMany({
                where,
                include,
                orderBy,
                skip,
                take: limit,
            }),
        ]);

        return res.json(buildPaginationResponse(invoices.map((inv) => stripInvoiceHpp(inv, req)), total, page, limit));
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Membuat invoice baru (mendukung Invoice Servis terikat tiket & Invoice Retail/POS langsung)
async function create(req, res) {
    try {
        const {
            tipe_invoice,
            tiket_id,
            customer_id = null,
            customer_nama = null,
            customer_telepon = null,
            items = null,
            biaya_jasa = 0,
            diskon = 0,
            promotion_id = null,
            kode_promo = null,
            keterangan_diskon = null,
            nominal_dp = 0,
            status_pembayaran,
            metode_pembayaran = "Tunai",
            catatan
        } = req.body;

        const isRetail = tipe_invoice === "retail" || (!tiket_id && Array.isArray(items));

        // === BRANCH A: RETAIL / POS DIRECT INVOICE ===
        if (isRetail) {
            if (!Array.isArray(items) || items.length === 0) {
                return res.status(400).json({ message: "Minimal 1 item barang/jasa wajib ditambahkan" });
            }
            if (items.length > 100) {
                return res.status(400).json({ message: "Maksimal 100 item per transaksi retail" });
            }

            const dp = Math.max(0, Number(nominal_dp) || 0);
            const runRetailTx = async (attempt) => prisma.$transaction(async (tx) => {
                let resolvedCustomerId = null;
                let resolvedCustomerName = customer_nama ? String(customer_nama).trim().slice(0, 180) : "Walk-in Cash";
                let resolvedCustomerPhone = customer_telepon ? String(customer_telepon).trim().slice(0, 50) : null;

                if (customer_id) {
                    const cust = await tx.customer.findFirst({
                        where: { id: Number(customer_id), is_active: true },
                        select: { id: true, nama: true, nomor_telepon: true },
                    });
                    if (!cust) {
                        throw createHttpError(404, "Pelanggan tidak ditemukan atau sudah dinonaktifkan", "CUSTOMER_NOT_FOUND");
                    }
                    resolvedCustomerId = cust.id;
                    resolvedCustomerName = cust.nama;
                    resolvedCustomerPhone = cust.nomor_telepon;
                } else if (resolvedCustomerPhone) {
                    const normalizedPhone = normalizePhone(resolvedCustomerPhone);
                    if (normalizedPhone) {
                        const matchedCustomer = await tx.customer.findFirst({
                            where: { nomor_telepon: normalizedPhone, is_active: true },
                            select: { id: true, nama: true, nomor_telepon: true },
                        });
                        if (matchedCustomer) {
                            resolvedCustomerId = matchedCustomer.id;
                            resolvedCustomerPhone = matchedCustomer.nomor_telepon;
                            if (!customer_nama || resolvedCustomerName.toLowerCase() === "walk-in cash") {
                                resolvedCustomerName = matchedCustomer.nama;
                            }
                        }
                    }
                }

                const preparedItems = [];
                let totalGoods = 0;
                let totalService = 0;
                let totalModal = 0;

                for (const raw of items) {
                    const namaItem = String(raw?.nama_item || "").trim();
                    const qty = Math.max(1, parseInt(raw?.jumlah, 10) || 1);
                    const hargaSatuan = Number(raw?.harga_satuan);
                    if (!namaItem) {
                        throw createHttpError(400, "Nama item tidak boleh kosong", "INVALID_ITEM");
                    }
                    if (Number.isNaN(hargaSatuan) || hargaSatuan < 0) {
                        throw createHttpError(400, `Harga item "${namaItem}" tidak valid`, "INVALID_PRICE");
                    }

                    let sparepartId = raw?.sparepart_id ? Number(raw.sparepart_id) : null;
                    let hargaModal = Math.max(0, Number(raw?.harga_modal) || 0);
                    let kategori = raw?.kategori ? String(raw.kategori).trim().slice(0, 80) : "RETAIL";

                    if (sparepartId) {
                        const part = await tx.sparepart.findUnique({
                            where: { id: sparepartId },
                            select: { id: true, nama: true, stok: true, harga_beli: true, kategori: true, sub_kategori: true },
                        });
                        if (!part) {
                            throw createHttpError(404, `Sparepart #${sparepartId} tidak ditemukan`, "SPAREPART_NOT_FOUND");
                        }
                        const deducted = await tx.sparepart.updateMany({
                            where: { id: sparepartId, stok: { gte: qty } },
                            data: { stok: { decrement: qty } },
                        });
                        if (deducted.count === 0) {
                            throw createHttpError(400, `Stok "${part.nama}" tidak mencukupi (tersedia ${part.stok}, diminta ${qty})`, "INSUFFICIENT_STOCK");
                        }
                        hargaModal = Number(part.harga_beli) || 0;
                        if (!raw?.kategori) kategori = part.sub_kategori || part.kategori || "SPAREPART";
                    }

                    const subtotal = hargaSatuan * qty;
                    totalModal += hargaModal * qty;
                    if (kategori.toUpperCase() === "SERVICE") {
                        totalService += subtotal;
                    } else {
                        totalGoods += subtotal;
                    }

                    preparedItems.push({
                        sparepart_id: sparepartId,
                        nama_item: namaItem.slice(0, 255),
                        kategori,
                        kode_barang: raw?.kode_barang ? String(raw.kode_barang).trim().slice(0, 60) : null,
                        jumlah: qty,
                        harga_modal: hargaModal,
                        harga_satuan: hargaSatuan,
                        subtotal,
                        supplier_nama: raw?.supplier_nama ? String(raw.supplier_nama).trim().slice(0, 150) : null,
                        penjual_nama: raw?.penjual_nama ? String(raw.penjual_nama).trim().slice(0, 100) : (req.user?.nama || "Kasir"),
                    });
                }

                const subtotalAll = totalGoods + totalService;
                const finalDisc = Math.min(subtotalAll, Math.max(0, Number(diskon) || 0));
                const finalKeteranganDiskon = finalDisc > 0
                    ? (keterangan_diskon ? String(keterangan_diskon).trim().slice(0, 255) : "Penyesuaian Harga / Apresiasi")
                    : null;
                const total_biaya = Math.max(0, subtotalAll - finalDisc);

                let finalStatus = status_pembayaran;
                if (!finalStatus) {
                    if (dp > 0 && dp < total_biaya) finalStatus = "dp_awal";
                    else finalStatus = "lunas";
                }

                // Generate unique nomor_bon: POS-YYYYMM-XXXX (with collision retry safety)
                const now = new Date();
                const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
                const latestPos = await tx.invoice.findFirst({
                    where: { nomor_bon: { startsWith: `POS-${ym}-` } },
                    orderBy: { id: "desc" },
                    select: { nomor_bon: true },
                });
                let nextSeq = 1;
                if (latestPos?.nomor_bon) {
                    const lastNum = parseInt(latestPos.nomor_bon.split("-").pop(), 10);
                    if (!Number.isNaN(lastNum)) nextSeq = lastNum + 1;
                }
                const seqOffset = attempt > 0 ? attempt : 0;
                const randomSuffix = attempt >= 2 ? `-${Math.floor(10 + Math.random() * 89)}` : "";
                const nomor_bon = `POS-${ym}-${String(nextSeq + seqOffset).padStart(4, "0")}${randomSuffix}`;

                return tx.invoice.create({
                    data: {
                        tipe_invoice: "retail",
                        nomor_bon,
                        customer_id: resolvedCustomerId,
                        customer_nama: resolvedCustomerName,
                        customer_telepon: resolvedCustomerPhone,
                        kasir_nama: req.user?.nama || "Kasir",
                        biaya_jasa: totalService,
                        biaya_sparepart: totalGoods,
                        total_modal: totalModal,
                        diskon: finalDisc,
                        keterangan_diskon: finalKeteranganDiskon,
                        nominal_dp: dp,
                        total_biaya,
                        status_pembayaran: finalStatus,
                        metode_pembayaran: String(metode_pembayaran || "Tunai").trim(),
                        catatan: catatan ? String(catatan).trim() : null,
                        items: { create: preparedItems },
                    },
                    include: {
                        customer: { select: { id: true, nama: true, nomor_telepon: true, alamat: true } },
                        items: { orderBy: { id: "asc" } },
                    },
                });
            });

            let retailInvoice;
            for (let attempt = 0; attempt < 3; attempt++) {
                try {
                    retailInvoice = await runRetailTx(attempt);
                    break;
                } catch (txErr) {
                    if (txErr?.code === "P2002" && attempt < 2) {
                        continue;
                    }
                    throw txErr;
                }
            }

            broadcast("invoice:created", { id: retailInvoice.id, nomor_bon: retailInvoice.nomor_bon, tipe_invoice: "retail" });
            broadcast("dashboard:refresh");

            return res.status(201).json({
                message: "Invoice penjualan retail berhasil diterbitkan",
                data: stripInvoiceHpp(retailInvoice, req),
            });
        }

        // === BRANCH B: SERVICE TICKET INVOICE (EXISTING FLOW) ===
        const jasa = Number(biaya_jasa);
        if (biaya_jasa === "" || biaya_jasa === undefined || biaya_jasa === null || Number.isNaN(jasa) || jasa < 0) {
            return res.status(400).json({ message: "Biaya jasa harus berupa angka dan tidak boleh negatif" });
        }

        const dp = Math.max(0, Number(nominal_dp) || 0);

        const invoice = await prisma.$transaction(async (tx) => {
            const tiket = await tx.tiketServis.findUnique({
                where: { id: Number(tiket_id) },
                include: {
                    invoice: true,
                    perangkat: { include: { customer: true } },
                    penggunaan_sparepart: { include: { sparepart: { select: SPAREPART_SAFE_SELECT } } },
                },
            });

            if (!tiket) {
                throw createHttpError(404, "Tiket servis tidak ditemukan", "TICKET_NOT_FOUND");
            }

            if (tiket.status === "dibatalkan") {
                throw createHttpError(400, "Tidak dapat menerbitkan invoice untuk tiket yang telah dibatalkan.", "TICKET_CANCELLED");
            }

            if (tiket.invoice) {
                throw createHttpError(400, "Invoice untuk tiket ini sudah ada", "INVOICE_EXISTS");
            }

            const biaya_sparepart = (tiket.penggunaan_sparepart || []).reduce((total, p) => {
                return total + (Number(p.sparepart?.harga) || 0) * (Number(p.jumlah) || 0);
            }, 0);

            const subtotal = jasa + biaya_sparepart;
            let finalDisc = 0;
            let finalPromotionId = null;
            let finalKeteranganDiskon = null;

            const hasPromoInput =
                (promotion_id !== null && promotion_id !== undefined && String(promotion_id).trim() !== "") ||
                (kode_promo !== null && kode_promo !== undefined && String(kode_promo).trim() !== "");

            if (hasPromoInput) {
                let promo = null;
                if (promotion_id !== null && promotion_id !== undefined && String(promotion_id).trim() !== "") {
                    promo = await tx.promotion.findUnique({ where: { id: Number(promotion_id) } });
                } else {
                    const cleanCode = normalizePromoCode(String(kode_promo));
                    promo = await tx.promotion.findUnique({ where: { kode_promo: cleanCode } });
                }

                if (!promo) {
                    throw createHttpError(404, "Promo yang dipilih tidak ditemukan.", "PROMO_NOT_FOUND");
                }

                const customerAlreadyUsed = promo.satu_kali_per_pelanggan
                    ? await hasCustomerRedeemedPromo(tx, promo.id, tiket.perangkat?.customer)
                    : false;

                const evaluation = evaluatePromotionEligibility(promo, {
                    biaya_jasa: jasa,
                    biaya_sparepart,
                    jenis_perangkat: tiket.perangkat?.jenis_perangkat || "",
                    sla_paket: tiket.sla_paket || "reguler",
                    now: new Date(),
                    customerAlreadyUsed,
                });

                if (!evaluation.eligible) {
                    throw createHttpError(400, evaluation.reason, evaluation.code);
                }

                // Atomic optimistic quota lock: protects against concurrent cashiers claiming the last slot
                const quotaGuard =
                    promo.kuota_total !== null && promo.kuota_total !== undefined
                        ? { id: promo.id, is_active: true, kuota_terpakai: { lt: promo.kuota_total } }
                        : { id: promo.id, is_active: true };

                const claimResult = await tx.promotion.updateMany({
                    where: quotaGuard,
                    data: { kuota_terpakai: { increment: 1 } },
                });

                if (claimResult.count === 0) {
                    throw createHttpError(
                        409,
                        "Maaf, kuota promo baru saja habis terpakai kasir lain atau promo telah dinonaktifkan.",
                        "PROMO_QUOTA_RACE"
                    );
                }

                finalDisc = evaluation.discount;
                finalPromotionId = promo.id;
                finalKeteranganDiskon = keterangan_diskon && String(keterangan_diskon).trim()
                    ? String(keterangan_diskon).trim().slice(0, 255)
                    : `Promo: ${promo.nama_promo} (${promo.kode_promo})`.slice(0, 255);
            } else {
                const rawManualDisc = Math.max(0, Number(diskon) || 0);
                finalDisc = Math.min(subtotal, Math.round(rawManualDisc));
                finalKeteranganDiskon = finalDisc > 0
                    ? (keterangan_diskon && String(keterangan_diskon).trim()
                        ? String(keterangan_diskon).trim().slice(0, 255)
                        : "Penyesuaian Harga / Apresiasi")
                    : null;
            }

            const total_biaya = Math.max(0, subtotal - finalDisc);

            // Tentukan status pembayaran otomatis jika tidak dispesifikasikan eksplisit
            let statusBayar = status_pembayaran;
            if (!statusBayar) {
                if (dp >= total_biaya || total_biaya === 0) {
                    statusBayar = "lunas";
                } else if (dp > 0) {
                    statusBayar = "dp_awal";
                } else {
                    statusBayar = "belum_lunas";
                }
            }

            return tx.invoice.create({
                data: {
                    tiket_id: Number(tiket_id),
                    biaya_jasa: jasa,
                    biaya_sparepart,
                    diskon: finalDisc,
                    promotion_id: finalPromotionId,
                    keterangan_diskon: finalKeteranganDiskon,
                    nominal_dp: dp,
                    total_biaya,
                    status_pembayaran: statusBayar,
                    metode_pembayaran: String(metode_pembayaran || "Tunai").trim(),
                    catatan: catatan ? String(catatan).trim() : null,
                },
                include: {
                    promotion: { select: PROMO_SELECT },
                    tiket: {
                        include: {
                            perangkat: { include: { customer: true } },
                            penggunaan_sparepart: { include: { sparepart: { select: SPAREPART_SAFE_SELECT } } },
                        },
                    },
                },
            });
        });

        broadcast("invoice:created", { id: invoice.id, tiket_id: invoice.tiket_id });
        broadcast("dashboard:refresh");
        if (invoice.promotion_id) {
            broadcast("marketing:updated", { id: invoice.promotion_id });
        }

        return res.status(201).json({ message: "Invoice berhasil dibuat", data: stripInvoiceHpp(invoice, req) });
    } catch (error) {
        if (error.status) {
            return res.status(error.status).json({ message: error.message, code: error.code });
        }
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Memperbarui biaya jasa & status pembayaran invoice
async function update(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "ID invoice tidak valid" });
        }
        const {
            biaya_jasa,
            diskon,
            keterangan_diskon,
            remove_promotion = false,
            nominal_dp,
            status_pembayaran,
            metode_pembayaran,
            catatan
        } = req.body;

        const { updated, promoTouchedId } = await prisma.$transaction(async (tx) => {
            const invoice = await tx.invoice.findUnique({
                where: { id },
                include: { tiket: true, promotion: true },
            });

            if (!invoice) {
                throw createHttpError(404, "Invoice tidak ditemukan", "INVOICE_NOT_FOUND");
            }

            const jasa = biaya_jasa !== undefined ? Number(biaya_jasa) : invoice.biaya_jasa;
            if (Number.isNaN(jasa) || jasa < 0) {
                throw createHttpError(400, "Biaya jasa harus berupa angka dan tidak boleh negatif", "INVALID_JASA");
            }

            const subtotal = jasa + invoice.biaya_sparepart;
            let finalPromotionId = invoice.promotion_id;
            let finalDisc = invoice.diskon || 0;
            let finalKeteranganDiskon = invoice.keterangan_diskon;
            let touchedPromo = null;

            if (remove_promotion && invoice.promotion_id) {
                const detached = await tx.invoice.updateMany({
                    where: { id: invoice.id, promotion_id: invoice.promotion_id },
                    data: { promotion_id: null },
                });
                if (detached.count > 0) {
                    await tx.promotion.updateMany({
                        where: { id: invoice.promotion_id, kuota_terpakai: { gt: 0 } },
                        data: { kuota_terpakai: { decrement: 1 } },
                    });
                    touchedPromo = invoice.promotion_id;
                }
                finalPromotionId = null;
                finalDisc = diskon !== undefined ? Math.min(subtotal, Math.max(0, Number(diskon) || 0)) : 0;
                finalKeteranganDiskon = finalDisc > 0
                    ? (keterangan_diskon ? String(keterangan_diskon).trim().slice(0, 255) : "Penyesuaian Harga / Apresiasi")
                    : null;
            } else if (invoice.promotion_id && invoice.promotion) {
                // Re-evaluate discount cleanly if biaya_jasa changed while promo remains linked (enforce minimal_transaksi)
                if (biaya_jasa !== undefined) {
                    const minTx = Number(invoice.promotion.minimal_transaksi) || 0;
                    if (minTx > 0 && subtotal < minTx) {
                        finalDisc = 0;
                    } else {
                        const recalc = calculatePromotionDiscount(invoice.promotion, {
                            biaya_jasa: jasa,
                            biaya_sparepart: invoice.biaya_sparepart,
                        });
                        finalDisc = recalc.discount;
                    }
                }
                if (keterangan_diskon !== undefined) {
                    finalKeteranganDiskon = keterangan_diskon ? String(keterangan_diskon).trim().slice(0, 255) : invoice.keterangan_diskon;
                }
            } else {
                finalDisc = diskon !== undefined
                    ? Math.min(subtotal, Math.max(0, Number(diskon) || 0))
                    : Math.min(subtotal, invoice.diskon || 0);
                if (keterangan_diskon !== undefined) {
                    finalKeteranganDiskon = finalDisc > 0 && keterangan_diskon
                        ? String(keterangan_diskon).trim().slice(0, 255)
                        : finalDisc > 0 ? "Penyesuaian Harga / Apresiasi" : null;
                } else if (finalDisc === 0) {
                    finalKeteranganDiskon = null;
                }
            }

            const dp = nominal_dp !== undefined ? Math.max(0, Number(nominal_dp) || 0) : (invoice.nominal_dp || 0);
            const total_biaya = Math.max(0, subtotal - finalDisc);

            let statusBayar = status_pembayaran !== undefined ? status_pembayaran : invoice.status_pembayaran;
            if (!statusBayar && status_pembayaran === undefined) {
                if (dp >= total_biaya || total_biaya === 0) {
                    statusBayar = "lunas";
                } else if (dp > 0) {
                    statusBayar = "dp_awal";
                } else {
                    statusBayar = "belum_lunas";
                }
            }

            const result = await tx.invoice.update({
                where: { id },
                data: {
                    biaya_jasa: jasa,
                    diskon: finalDisc,
                    promotion_id: finalPromotionId,
                    keterangan_diskon: finalKeteranganDiskon,
                    nominal_dp: dp,
                    total_biaya,
                    status_pembayaran: statusBayar,
                    metode_pembayaran: metode_pembayaran !== undefined ? String(metode_pembayaran).trim() : undefined,
                    catatan: catatan !== undefined ? (catatan ? String(catatan).trim() : null) : undefined,
                },
                include: {
                    promotion: { select: PROMO_SELECT },
                    customer: { select: { id: true, nama: true, nomor_telepon: true, alamat: true } },
                    items: { orderBy: { id: "asc" } },
                    tiket: {
                        include: {
                            perangkat: { include: { customer: true } },
                            penggunaan_sparepart: { include: { sparepart: { select: SPAREPART_SAFE_SELECT } } },
                            teknisi: { select: { nama: true } },
                            diagnosis: true
                        },
                    },
                },
            });

            return { updated: result, promoTouchedId: touchedPromo || result.promotion_id };
        });

        broadcast("invoice:updated", { id: updated.id, tiket_id: updated.tiket_id });
        broadcast("dashboard:refresh");
        if (promoTouchedId) {
            broadcast("marketing:updated", { id: promoTouchedId });
        }

        return res.json({ message: "Invoice berhasil diperbarui", data: stripInvoiceHpp(updated, req) });
    } catch (error) {
        if (error.status) {
            return res.status(error.status).json({ message: error.message, code: error.code });
        }
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Mengambil detail invoice berdasarkan ID (mendukung pencarian via ID invoice maupun tiket_id)
async function getById(req, res) {
    try {
        const paramId = Number(req.params.id);
        if (!Number.isInteger(paramId) || paramId < 1) {
            return res.status(400).json({ message: "ID invoice tidak valid" });
        }
        let invoice = await prisma.invoice.findUnique({
            where: { id: paramId },
            include: {
                promotion: { select: PROMO_SELECT },
                customer: { select: { id: true, nama: true, nomor_telepon: true, alamat: true } },
                items: { orderBy: { id: "asc" } },
                tiket: {
                    include: {
                        perangkat: { include: { customer: true } },
                        penggunaan_sparepart: { include: { sparepart: { select: SPAREPART_SAFE_SELECT } } },
                        teknisi: { select: { nama: true } },
                        diagnosis: true
                    },
                },
            },
        });

        // Fallback: Jika tidak ditemukan dengan invoice id, cari apakah parameter adalah tiket_id
        if (!invoice) {
            invoice = await prisma.invoice.findUnique({
                where: { tiket_id: paramId },
                include: {
                    promotion: { select: PROMO_SELECT },
                    customer: { select: { id: true, nama: true, nomor_telepon: true, alamat: true } },
                    items: { orderBy: { id: "asc" } },
                    tiket: {
                        include: {
                            perangkat: { include: { customer: true } },
                            penggunaan_sparepart: { include: { sparepart: { select: SPAREPART_SAFE_SELECT } } },
                            teknisi: { select: { nama: true } },
                            diagnosis: true
                        },
                    },
                },
            });
        }

        if (!invoice) {
            return res.status(404).json({ message: "Invoice tidak ditemukan" });
        }

        return res.json(stripInvoiceHpp(invoice, req));
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Mengambil rekapitulasi laporan keuangan & performa servis periodik
async function getReport(req, res) {
    try {
        const { startDate, endDate } = req.query;

        const dateFilter = {};
        if (startDate) {
            dateFilter.gte = new Date(startDate);
        }
        if (endDate) {
            const end = new Date(endDate);
            end.setHours(23, 59, 59, 999);
            dateFilter.lte = end;
        }

        const invoiceWhere = {
            status_pembayaran: { not: "dibatalkan" },
            OR: [
                { tiket_id: null },
                { tiket: { status: { not: "dibatalkan" } } },
            ],
            ...(Object.keys(dateFilter).length > 0 ? { created_at: dateFilter } : {}),
        };
        const tiketWhere = Object.keys(dateFilter).length > 0 ? { created_at: dateFilter } : {};

        const [invoices, tikets] = await Promise.all([
            prisma.invoice.findMany({
                where: invoiceWhere,
                include: {
                    customer: { select: { id: true, nama: true, nomor_telepon: true } },
                    items: { select: { nama_item: true, kategori: true, jumlah: true, subtotal: true, harga_modal: true } },
                    tiket: {
                        include: {
                            perangkat: { include: { customer: true } },
                            teknisi: { select: { id: true, nama: true } }
                        }
                    }
                },
                orderBy: { created_at: "desc" }
            }),
            prisma.tiketServis.findMany({
                where: tiketWhere,
                include: {
                    teknisi: { select: { id: true, nama: true } }
                }
            })
        ]);

        const totalPendapatan = invoices.reduce((sum, inv) => sum + inv.total_biaya, 0);
        const totalJasa = invoices.reduce((sum, inv) => sum + inv.biaya_jasa, 0);
        const totalSparepart = invoices.reduce((sum, inv) => sum + inv.biaya_sparepart, 0);
        const totalDiskon = invoices.reduce((sum, inv) => sum + (inv.diskon || 0), 0);
        const servisInvoices = invoices.filter((inv) => inv.tipe_invoice !== "retail");
        const retailInvoices = invoices.filter((inv) => inv.tipe_invoice === "retail");
        const pendapatanServis = servisInvoices.reduce((sum, inv) => sum + inv.total_biaya, 0);
        const pendapatanRetail = retailInvoices.reduce((sum, inv) => sum + inv.total_biaya, 0);
        const showHpp = canViewInvoiceHpp(req);
        const totalModal = showHpp ? invoices.reduce((sum, inv) => sum + (inv.total_modal || 0), 0) : undefined;
        const labaKotor = showHpp ? Math.max(0, totalPendapatan - totalModal) : undefined;
        const marginPersen = showHpp && totalPendapatan > 0
            ? Math.round((labaKotor / totalPendapatan) * 1000) / 10
            : showHpp ? 0 : undefined;

        // Rekap Metode Pembayaran & Kasir & Tren Bulanan & Top Item
        const metodeMap = {};
        const kasirMap = {};
        const monthlyMap = {};
        const itemMap = {};

        for (const inv of invoices) {
            const metode = (inv.metode_pembayaran || "Tunai").trim() || "Tunai";
            if (!metodeMap[metode]) metodeMap[metode] = { metode, jumlah: 0, total: 0 };
            metodeMap[metode].jumlah += 1;
            metodeMap[metode].total += inv.total_biaya || 0;

            const kasir = inv.kasir_nama || inv.tiket?.teknisi?.nama || "Kasir Toko";
            if (!kasirMap[kasir]) kasirMap[kasir] = { nama: kasir, transaksi: 0, totalOmset: 0 };
            kasirMap[kasir].transaksi += 1;
            kasirMap[kasir].totalOmset += inv.total_biaya || 0;

            const d = new Date(inv.created_at);
            const ymKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
            if (!monthlyMap[ymKey]) {
                monthlyMap[ymKey] = {
                    periode: ymKey,
                    servis: 0,
                    retail: 0,
                    total: 0,
                    ...(showHpp ? { modal: 0, labaKotor: 0 } : {})
                };
            }
            if (inv.tipe_invoice === "retail") monthlyMap[ymKey].retail += inv.total_biaya || 0;
            else monthlyMap[ymKey].servis += inv.total_biaya || 0;
            monthlyMap[ymKey].total += inv.total_biaya || 0;
            if (showHpp) {
                monthlyMap[ymKey].modal += inv.total_modal || 0;
                monthlyMap[ymKey].labaKotor = Math.max(0, monthlyMap[ymKey].total - monthlyMap[ymKey].modal);
            }

            for (const it of inv.items || []) {
                const key = (it.nama_item || "Item").trim().toUpperCase();
                if (!itemMap[key]) {
                    itemMap[key] = {
                        nama_item: it.nama_item || "Item",
                        kategori: it.kategori || "Umum",
                        qty: 0,
                        omset: 0,
                        ...(showHpp ? { modal: 0, laba: 0 } : {})
                    };
                }
                const qty = Number(it.jumlah) || 1;
                const omset = Number(it.subtotal) || 0;
                itemMap[key].qty += qty;
                itemMap[key].omset += omset;
                if (showHpp) {
                    const modal = (Number(it.harga_modal) || 0) * qty;
                    itemMap[key].modal += modal;
                    itemMap[key].laba = itemMap[key].omset - itemMap[key].modal;
                }
            }
        }

        const metodePembayaranSummary = Object.values(metodeMap).sort((a, b) => b.total - a.total);
        const kasirSummary = Object.values(kasirMap).sort((a, b) => b.totalOmset - a.totalOmset).slice(0, 12);
        const monthlyTrend = Object.values(monthlyMap).sort((a, b) => a.periode.localeCompare(b.periode));
        const topItems = Object.values(itemMap).sort((a, b) => b.omset - a.omset).slice(0, 15);

        // Rekap status servis
        const tiketSelesai = tikets.filter(t => ["selesai", "diambil"].includes(t.status)).length;
        const tiketProses = tikets.filter(t => !["selesai", "diambil", "dibatalkan"].includes(t.status)).length;
        const tiketBatal = tikets.filter(t => t.status === "dibatalkan").length;

        // Rekap performa teknisi
        const teknisiMap = {};
        tikets.forEach(t => {
            const nama = t.teknisi?.nama || "Belum Ditugaskan";
            if (!teknisiMap[nama]) {
                teknisiMap[nama] = { nama, totalTiket: 0, tiketSelesai: 0, totalOmset: 0 };
            }
            teknisiMap[nama].totalTiket += 1;
            if (["selesai", "diambil"].includes(t.status)) {
                teknisiMap[nama].tiketSelesai += 1;
            }
        });

        invoices.forEach(inv => {
            if (inv.tipe_invoice === "retail" || !inv.tiket_id) return;
            const nama = inv.tiket?.teknisi?.nama || "Belum Ditugaskan";
            if (!teknisiMap[nama]) {
                teknisiMap[nama] = { nama, totalTiket: 0, tiketSelesai: 0, totalOmset: 0 };
            }
            teknisiMap[nama].totalOmset += inv.total_biaya;
        });

        const ringkasanTeknisi = Object.values(teknisiMap);

        return res.json({
            summary: {
                totalInvoices: invoices.length,
                totalPendapatan,
                pendapatanServis,
                pendapatanRetail,
                jumlahTransaksiServis: servisInvoices.length,
                jumlahTransaksiRetail: retailInvoices.length,
                totalJasa,
                totalSparepart,
                totalDiskon,
                ...(showHpp ? { totalModal, labaKotor, marginPersen } : {}),
                totalTiketMasuk: tikets.length,
                tiketSelesai,
                tiketProses,
                tiketBatal
            },
            ringkasanTeknisi,
            metodePembayaranSummary,
            kasirSummary,
            monthlyTrend,
            topItems,
            invoices: invoices.map((inv) => stripInvoiceHpp(inv, req))
        });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Simpan Tanda Tangan Pelanggan di Invoice (Kasir / Front Desk)
async function saveCustomerSignature(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "ID invoice tidak valid" });
        }
        const { ttd_customer, ttd_customer_nama } = req.body;

        if (!ttd_customer) {
            return res.status(400).json({ message: "Goresan tanda tangan digital wajib ada" });
        }

        const invoice = await prisma.invoice.findUnique({
            where: { id },
            include: { tiket: { include: { perangkat: { include: { customer: true } } } } }
        });

        if (!invoice) {
            return res.status(404).json({ message: "Invoice tidak ditemukan" });
        }

        const signerName = ttd_customer_nama || invoice.tiket?.perangkat?.customer?.nama || invoice.customer_nama || "Pelanggan";
        const signDate = new Date();

        const updated = await prisma.invoice.update({
            where: { id },
            data: {
                ttd_customer,
                ttd_customer_at: signDate,
                ttd_customer_nama: signerName
            },
            include: {
                promotion: { select: PROMO_SELECT },
                customer: { select: { id: true, nama: true, nomor_telepon: true, alamat: true } },
                items: { orderBy: { id: "asc" } },
                tiket: {
                    include: {
                        perangkat: { include: { customer: true } },
                        penggunaan_sparepart: { include: { sparepart: { select: SPAREPART_SAFE_SELECT } } },
                        teknisi: { select: { nama: true } },
                        diagnosis: true
                    }
                }
            }
        });

        // Catat log perbaikan serah terima digital hanya jika terhubung ke tiket servis
        if (invoice.tiket_id) {
            await prisma.logPerbaikan.create({
                data: {
                    tiket_id: invoice.tiket_id,
                    fase: "Penyerahan Unit",
                    catatan: `[TTD Kasir] Pelanggan (${signerName}) telah menandatangani nota serah terima secara digital.`
                }
            });
            broadcast("tiket:updated", { id: updated.tiket_id });
        }

        broadcast("invoice:updated", { id: updated.id, tiket_id: updated.tiket_id });
        broadcast("dashboard:refresh");

        return res.json({
            message: "Tanda tangan pelanggan berhasil disimpan",
            data: stripInvoiceHpp(updated, req)
        });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Menyimpan tanda tangan digital staf/admin/toko pada invoice
async function saveAdminSignature(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "ID invoice tidak valid" });
        }
        const { signature, signer_nama } = req.body;

        if (!signature) {
            return res.status(400).json({ message: "Goresan tanda tangan admin wajib ada" });
        }

        const invoice = await prisma.invoice.findUnique({
            where: { id },
            include: { tiket: true }
        });

        if (!invoice) {
            return res.status(404).json({ message: "Invoice tidak ditemukan" });
        }

        const signerName = signer_nama || req.user?.nama || "Admin Yangversa";
        const signDate = new Date();

        const updated = await prisma.invoice.update({
            where: { id },
            data: {
                ttd_admin: signature,
                ttd_admin_at: signDate,
                ttd_admin_nama: signerName
            },
            include: {
                promotion: { select: PROMO_SELECT },
                customer: { select: { id: true, nama: true, nomor_telepon: true, alamat: true } },
                items: { orderBy: { id: "asc" } },
                tiket: {
                    include: {
                        perangkat: { include: { customer: true } },
                        penggunaan_sparepart: { include: { sparepart: { select: SPAREPART_SAFE_SELECT } } },
                        teknisi: { select: { nama: true } },
                        diagnosis: true
                    }
                }
            }
        });

        broadcast("invoice:updated", { id: updated.id, tiket_id: updated.tiket_id });
        if (updated.tiket_id) {
            broadcast("tiket:updated", { id: updated.tiket_id });
        }
        broadcast("dashboard:refresh");

        return res.json({
            message: "Tanda tangan petugas workshop berhasil disimpan",
            data: stripInvoiceHpp(updated, req)
        });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Void / Retur Nota Retail POS secara atomik (kembalikan stok gudang + cegah double-void)
async function voidInvoice(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "ID invoice tidak valid" });
        }
        const alasan = String(req.body?.alasan || req.body?.keterangan_void || "").trim();
        if (alasan.length < 5) {
            return res.status(400).json({ message: "Keterangan pembatalan / retur wajib diisi minimal 5 karakter" });
        }

        const result = await prisma.$transaction(async (tx) => {
            const existing = await tx.invoice.findUnique({
                where: { id },
                include: { items: true },
            });
            if (!existing) {
                throw createHttpError(404, "Invoice tidak ditemukan", "INVOICE_NOT_FOUND");
            }
            if (existing.tiket_id) {
                throw createHttpError(400, "Pembatalan invoice servis dilakukan melalui pembatalan tiket terkait agar stok & status unit tetap sinkron.", "SERVICE_INVOICE_USE_TICKET");
            }
            if (existing.status_pembayaran === "dibatalkan") {
                throw createHttpError(409, "Invoice ini sudah dibatalkan sebelumnya.", "ALREADY_VOIDED");
            }

            const voidNote = `[VOID/RETUR oleh ${req.user?.nama || "Staff"} pada ${new Date().toLocaleDateString("id-ID")}]: ${alasan.slice(0, 300)}`;
            const nextCatatan = existing.catatan ? `${existing.catatan}\n${voidNote}` : voidNote;

            // Atomic guard prevents double-restock under concurrent requests
            const locked = await tx.invoice.updateMany({
                where: { id, status_pembayaran: { not: "dibatalkan" } },
                data: {
                    status_pembayaran: "dibatalkan",
                    catatan: nextCatatan,
                },
            });
            if (locked.count === 0) {
                throw createHttpError(409, "Invoice sudah dibatalkan oleh sesi lain.", "VOID_RACE");
            }

            let restoredUnits = 0;
            for (const item of existing.items || []) {
                if (item.sparepart_id && item.jumlah > 0) {
                    await tx.sparepart.updateMany({
                        where: { id: item.sparepart_id },
                        data: { stok: { increment: item.jumlah } },
                    });
                    restoredUnits += item.jumlah;
                }
            }

            await tx.activityLog.create({
                data: {
                    user_id: req.user?.id || null,
                    user_nama: req.user?.nama || "Staff",
                    action: `Void/Retur Invoice Retail ${existing.nomor_bon || `#${existing.id}`} (${restoredUnits} unit stok dikembalikan): ${alasan.slice(0, 150)}`,
                    entity: "invoice",
                    entity_id: existing.id,
                },
            });

            const updated = await tx.invoice.findUnique({
                where: { id },
                include: {
                    customer: { select: { id: true, nama: true, nomor_telepon: true, alamat: true } },
                    items: { orderBy: { id: "asc" } },
                },
            });

            return { updated, restoredUnits };
        });

        broadcast("invoice:updated", { id: result.updated.id, status_pembayaran: "dibatalkan" });
        broadcast("dashboard:refresh");

        return res.json({
            message: `Nota retail berhasil dibatalkan (Void/Retur). ${result.restoredUnits > 0 ? `${result.restoredUnits} unit stok dikembalikan ke gudang.` : ""}`.trim(),
            restoredUnits: result.restoredUnits,
            data: stripInvoiceHpp(result.updated, req),
        });
    } catch (error) {
        if (error.status) {
            return res.status(error.status).json({ message: error.message, code: error.code });
        }
        return res.status(500).json({ message: "Terjadi kesalahan saat membatalkan invoice", error: error.message });
    }
}

module.exports = { getAll, create, update, getById, getReport, saveCustomerSignature, saveAdminSignature, voidInvoice };

