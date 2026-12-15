const prisma = require("../config/database");
const { 
    generateNomorTiket, 
    createWithNextBpbs,
    calculateWarrantyExpiry, 
    getWarrantyStatus,
    calculateSlaPengecekanTarget,
    calculateSlaPengerjaanTarget,
    calculateSlaTarget,
    getSlaStatus
} = require("../utils/tiket");
const { parsePagination, buildPaginationResponse } = require("../utils/pagination");
const { broadcast } = require("../utils/sse");
const { computeCustomerStatsAndBadges } = require("../utils/customerBadges");
const { recordActivity } = require("../services/activityLog.service");
const { relocateTicketMedia } = require("../services/mediaStorage");
const { hasPermission } = require("../services/authorization.service");
const { inferRecommendedSpecialties, normalizeSpecialties, parseSpecialtiesInput } = require("../utils/technicianSpecialties");

function formatTicketSpecialtyMetadata(ticket) {
    if (!ticket) return ticket;
    const teknisi = ticket.teknisi
        ? { ...ticket.teknisi, spesialisasi: normalizeSpecialties(ticket.teknisi.spesialisasi) }
        : ticket.teknisi;
    return {
        ...ticket,
        teknisi,
        recommended_specialties: inferRecommendedSpecialties({
            jenis_perangkat: ticket.perangkat?.jenis_perangkat,
            keluhan: ticket.keluhan
        })
    };
}

// Validasi transisi status yang diizinkan
const STATUS_TRANSITIONS = {
    diterima: ["didiagnosis", "dibatalkan"],
    didiagnosis: ["menunggu_persetujuan", "dibatalkan"],
    menunggu_persetujuan: ["disetujui", "dibatalkan"],
    disetujui: ["dalam_perbaikan", "dibatalkan"],
    dalam_perbaikan: ["selesai", "dibatalkan"],
    selesai: ["diambil", "dalam_perbaikan"],
    diambil: [],
    dibatalkan: [],
};

// Mengambil seluruh tiket servis
async function getAll(req, res) {
    try {
        const canViewInvoices = hasPermission(req.authorization, "invoices.view");
        const { status, teknisi_id, search, sortOrder, sla_paket, sla_urgency, spesialisasi } = req.query;
        const parsedSpecFilter = parseSpecialtiesInput(spesialisasi);
        if (parsedSpecFilter.error) {
            return res.status(400).json({ message: parsedSpecFilter.error });
        }
        const { isPaginated, page, limit, skip } = parsePagination(req.query);
        const andConditions = [];

        // Restriksi role Teknisi pada daftar antrean umum:
        // Jika browsing antrean tanpa search, teknisi hanya melihat tiket tugasnya sendiri
        // atau tiket baru berstatus 'diterima' yang belum ditangani teknisi siapapun.
        // Jika parameter search aktif (misal saat scan barcode atau mencari no tiket / SN),
        // izinkan pencarian mencakup seluruh tiket agar teknisi mengetahui status tiket tersebut
        // (apakah tiket baru atau sudah ditangani teknisi lain).
        if (!hasPermission(req.authorization, "tickets.view_all")) {
            andConditions.push({
                    OR: [
                        { teknisi_id: req.user.id },
                        { teknisi_id: null, status: { notIn: ["selesai", "diambil", "dibatalkan"] } }
                    ]
            });
        }
        if (teknisi_id) {
            andConditions.push({ teknisi_id: Number(teknisi_id) });
        }

        if (req.query.tipe_tiket === "garansi" || status === "klaim_garansi") {
            andConditions.push({ is_garansi_claim: true });
        }

        if (status && status !== "garansi_expiring" && status !== "aktif" && status !== "klaim_garansi") {
            andConditions.push({ status });
        } else if (status === "aktif") {
            andConditions.push({
                status: {
                    notIn: ["selesai", "diambil", "dibatalkan"],
                }
            });
        } else if (status === "garansi_expiring") {
            const now = new Date();
            const in7days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
            andConditions.push({
                garansi_berakhir_at: {
                    gte: now,
                    lte: in7days,
                }
            });
        }

        if (sla_paket && sla_paket !== "all") {
            andConditions.push({ sla_paket });
        }

        if (sla_urgency === "overdue") {
            // SLA Overdue membedakan 2 fase:
            // 1. Fase Pengecekan: status diterima/didiagnosis & target_pengecekan_at < now
            // 2. Fase Pengerjaan: status disetujui/dalam_perbaikan & target_selesai_at < now
            // PENTING: Status 'menunggu_persetujuan' bersifat IDLE/PAUSED (tidak dikenakan penalti overdue)
            const now = new Date();
            andConditions.push({
                OR: [
                    {
                        status: { in: ["diterima", "didiagnosis"] },
                        target_pengecekan_at: { lt: now }
                    },
                    {
                        status: { in: ["disetujui", "dalam_perbaikan"] },
                        target_selesai_at: { lt: now }
                    }
                ]
            });
        } else if (sla_urgency === "warning") {
            const now = new Date();
            const in12hours = new Date(Date.now() + 12 * 60 * 60 * 1000);
            andConditions.push({
                OR: [
                    {
                        status: { in: ["diterima", "didiagnosis"] },
                        target_pengecekan_at: { gte: now, lte: in12hours }
                    },
                    {
                        status: { in: ["disetujui", "dalam_perbaikan"] },
                        target_selesai_at: { gte: now, lte: in12hours }
                    }
                ]
            });
        }

        if (search) {
            andConditions.push({
                OR: [
                    { nomor_tiket: { contains: search } },
                    { keluhan: { contains: search } },
                    { perangkat: { customer: { nama: { contains: search } } } },
                    { perangkat: { merek: { contains: search } } },
                    { perangkat: { model: { contains: search } } },
                    { teknisi: { nama: { contains: search } } },
                ]
            });
        }

        const where = andConditions.length > 0 ? { AND: andConditions } : {};

        const orderDirection = sortOrder === "asc" ? "asc" : "desc";
        const orderBy = [{ created_at: orderDirection }, { id: orderDirection }];

        const include = {
            perangkat: { include: { customer: true } },
            teknisi: { select: { id: true, nama: true, foto_profile: true, spesialisasi: true } },
            invoice: canViewInvoices ? { select: { id: true, total_biaya: true } } : false,
            penggunaan_sparepart: {
                include: {
                    sparepart: {
                        select: { id: true, nama: true, kategori: true, sub_kategori: true, lokasi_rak: true, harga: true, stok: true, brand: true }
                    }
                }
            },
            parent_tiket: { select: { id: true, nomor_tiket: true, status: true } },
            child_claims: { select: { id: true, nomor_tiket: true, status: true } },
        };

        if (!isPaginated || parsedSpecFilter.value?.length) {
            const tikets = await prisma.tiketServis.findMany({
                where,
                include,
                orderBy,
            });

            let enrichedTikets = tikets.map(t => formatTicketSpecialtyMetadata({
                ...t,
                warranty_status: getWarrantyStatus(t),
                sla_status: getSlaStatus(t)
            }));

            if (parsedSpecFilter.value?.length) {
                enrichedTikets = enrichedTikets.filter(t =>
                    parsedSpecFilter.value.some(spec => t.recommended_specialties.includes(spec))
                );
            }

            if (!isPaginated) {
                return res.json(enrichedTikets);
            }

            const now = new Date();
            const in7days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
            const countBase = !hasPermission(req.authorization, "tickets.view_all")
                ? { OR: [{ teknisi_id: req.user.id }, { teknisi_id: null, status: { notIn: ["selesai", "diambil", "dibatalkan"] } }] }
                : {};
            const [unassignedCount, expiringWarrantyCount, expressCount, overdueCount] = await Promise.all([
                prisma.tiketServis.count({ where: { teknisi_id: null, status: { notIn: ["selesai", "diambil", "dibatalkan"] } } }),
                prisma.tiketServis.count({ where: { ...countBase, garansi_berakhir_at: { gte: now, lte: in7days } } }),
                prisma.tiketServis.count({ where: { ...countBase, status: { notIn: ["selesai", "diambil", "dibatalkan"] }, sla_paket: "express" } }),
                prisma.tiketServis.count({ where: { AND: [countBase, { OR: [{ status: { in: ["diterima", "didiagnosis"] }, target_pengecekan_at: { lt: now } }, { status: { in: ["disetujui", "dalam_perbaikan"] }, target_selesai_at: { lt: now } }] }] } })
            ]);
            return res.json(buildPaginationResponse(enrichedTikets.slice(skip, skip + limit), enrichedTikets.length, page, limit, {
                counts: { unassigned: unassignedCount, expiringWarranty: expiringWarrantyCount, express: expressCount, overdue: overdueCount }
            }));
        }

        const now = new Date();
        const in7days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

        const countBase = !hasPermission(req.authorization, "tickets.view_all")
            ? {
                OR: [
                    { teknisi_id: req.user.id },
                    { teknisi_id: null, status: { notIn: ["selesai", "diambil", "dibatalkan"] } }
                ]
            }
            : {};

        const [total, tikets, unassignedCount, expiringWarrantyCount, expressCount, overdueCount] = await Promise.all([
            prisma.tiketServis.count({ where }),
            prisma.tiketServis.findMany({
                where,
                include,
                orderBy,
                skip,
                take: limit,
            }),
            prisma.tiketServis.count({ where: { teknisi_id: null, status: { notIn: ["selesai", "diambil", "dibatalkan"] } } }),
            prisma.tiketServis.count({
                where: {
                    ...countBase,
                    garansi_berakhir_at: {
                        gte: now,
                        lte: in7days,
                    }
                }
            }),
            prisma.tiketServis.count({
                where: {
                    ...countBase,
                    status: { notIn: ["selesai", "diambil", "dibatalkan"] },
                    sla_paket: "express"
                }
            }),
            prisma.tiketServis.count({
                where: {
                    AND: [countBase, {
                        OR: [
                            { status: { in: ["diterima", "didiagnosis"] }, target_pengecekan_at: { lt: now } },
                            { status: { in: ["disetujui", "dalam_perbaikan"] }, target_selesai_at: { lt: now } }
                        ]
                    }]
                }
            })
        ]);

        const enrichedTikets = tikets.map(t => formatTicketSpecialtyMetadata({
            ...t,
            warranty_status: getWarrantyStatus(t),
            sla_status: getSlaStatus(t)
        }));

        return res.json(buildPaginationResponse(enrichedTikets, total, page, limit, {
            counts: {
                unassigned: unassignedCount,
                expiringWarranty: expiringWarrantyCount,
                express: expressCount,
                overdue: overdueCount,
            }
        }));
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Mengambil tiket servis berdasarkan ID atau Nomor Tiket (termasuk Riwayat Medis Perangkat / Device History)
async function getById(req, res) {
    try {
        const canViewAllTickets = hasPermission(req.authorization, "tickets.view_all");
        const canViewInvoices = hasPermission(req.authorization, "invoices.view");
        const relatedScope = canViewAllTickets ? {} : {
            OR: [
                { teknisi_id: req.user.id },
                { teknisi_id: null, status: { notIn: ["selesai", "diambil", "dibatalkan"] } }
            ]
        };
        const rawId = String(req.params.id || "").trim();
        const isNumeric = /^\d+$/.test(rawId);
        // Numeric parameter can be either DB primary key (id) or pure numeric BPBS nomor_tiket (e.g. "215323")
        const whereClause = isNumeric
            ? { OR: [{ id: Number(rawId) }, { nomor_tiket: rawId }] }
            : { nomor_tiket: rawId };

        const tiket = await prisma.tiketServis.findFirst({
            where: whereClause,
            include: {
                perangkat: {
                    include: {
                        customer: true,
                        tiket_servis: {
                            where: {
                                AND: [
                                    isNumeric
                                        ? { NOT: { OR: [{ id: Number(rawId) }, { nomor_tiket: rawId }] } }
                                        : { nomor_tiket: { not: rawId } },
                                    relatedScope
                                ]
                            },
                            include: {
                                teknisi: { select: { id: true, nama: true, foto_profile: true, spesialisasi: true } },
                                diagnosis: true,
                                penggunaan_sparepart: {
                                    include: {
                                        sparepart: {
                                            select: { id: true, nama: true, kategori: true, sub_kategori: true, lokasi_rak: true, harga: true, stok: true, brand: true }
                                        }
                                    }
                                },
                                invoice: canViewInvoices
                            },
                            orderBy: { created_at: "desc" }
                        }
                    }
                },
                teknisi: { select: { id: true, nama: true, foto_profile: true, spesialisasi: true } },
                diagnosis: true,
                log_perbaikan: { orderBy: { created_at: "desc" } },
                penggunaan_sparepart: {
                include: {
                    sparepart: {
                        select: { id: true, nama: true, kategori: true, sub_kategori: true, lokasi_rak: true, harga: true, stok: true, brand: true }
                    }
                }
            },
                invoice: canViewInvoices,
                peminjaman_loaner: {
                    include: { loaner_device: true },
                    orderBy: { created_at: "desc" }
                },
                supplier_rma: {
                    include: {
                        sparepart: {
                            select: { id: true, nama: true, kategori: true, sub_kategori: true, lokasi_rak: true, harga: true, stok: true, brand: true }
                        }
                    },
                    orderBy: { created_at: "desc" }
                },
                parent_tiket: {
                    select: {
                        id: true,
                        teknisi_id: true,
                        nomor_tiket: true,
                        status: true,
                        created_at: true,
                        tgl_diambil: true,
                        completed_at: true,
                        durasi_garansi: true,
                        garansi_berakhir_at: true,
                        keluhan: true
                    }
                },
                child_claims: {
                    select: {
                        id: true,
                        teknisi_id: true,
                        nomor_tiket: true,
                        status: true,
                        created_at: true,
                        keluhan: true
                    },
                    orderBy: { created_at: "desc" }
                }
            },
        });

        if (!tiket) {
            return res.status(404).json({ message: "Tiket servis tidak ditemukan" });
        }

        // Restriksi role Teknisi:
        // Hanya boleh membuka detail tiket yang:
        // 1. Sedang dihandle oleh dirinya sendiri (tiket.teknisi_id === req.user.id)
        // 2. Tiket yang belum di-assign ke siapapun (tiket.teknisi_id === null)
        if (!canViewAllTickets) {
            const isMyTicket = Number(tiket.teknisi_id) === Number(req.user.id);
            const isUnassignedPool = !tiket.teknisi_id && !["selesai", "diambil", "dibatalkan"].includes(tiket.status);
            if (!isMyTicket && !isUnassignedPool) {
                return res.status(403).json({ message: "Anda tidak memiliki akses ke tiket servis ini." });
            }
        }

        // Enrich profil customer dengan badge reputasi dan histori revisi ACC
        let enrichedCustomer = tiket.perangkat?.customer;
        if (enrichedCustomer?.id && canViewAllTickets && canViewInvoices) {
            try {
                const customerData = await prisma.customer.findUnique({
                    where: { id: enrichedCustomer.id },
                    include: {
                        perangkat: {
                            include: {
                                tiket_servis: {
                                    include: {
                                        invoice: { select: { total_biaya: true } }
                                    }
                                }
                            }
                        },
                        invoices: {
                            where: { tiket_id: null, status_pembayaran: { not: "dibatalkan" } },
                            select: { total_biaya: true, status_pembayaran: true }
                        }
                    }
                });

                if (customerData) {
                    const allCustomerTikets = [];
                    let totalBelanja = 0;
                    (customerData.perangkat || []).forEach(p => {
                        (p.tiket_servis || []).forEach(t => {
                            if (t) {
                                allCustomerTikets.push(t);
                                if (t.status !== "dibatalkan" && t.invoice?.total_biaya) totalBelanja += Number(t.invoice.total_biaya) || 0;
                            }
                        });
                    });
                    (customerData.invoices || []).forEach(inv => {
                        if (inv && inv.status_pembayaran !== "dibatalkan" && inv.total_biaya) {
                            totalBelanja += Number(inv.total_biaya) || 0;
                        }
                    });
                    const { stats, badges } = computeCustomerStatsAndBadges({
                        totalPerangkat: (customerData.perangkat || []).length,
                        tikets: allCustomerTikets,
                        totalBelanja,
                        customBadges: customerData.custom_badges
                    });
                    enrichedCustomer = {
                        ...enrichedCustomer,
                        stats: stats || {},
                        badges: badges || []
                    };
                }
            } catch (custErr) {
                console.warn("Gagal fetch data customer di tiket getById:", custErr.message);
            }
        }

        return res.json(formatTicketSpecialtyMetadata({
            ...tiket,
            parent_tiket: canViewAllTickets || !tiket.parent_tiket || Number(tiket.parent_tiket.teknisi_id) === Number(req.user.id)
                ? tiket.parent_tiket : null,
            child_claims: canViewAllTickets ? tiket.child_claims : tiket.child_claims?.filter(child =>
                Number(child.teknisi_id) === Number(req.user.id) || (!child.teknisi_id && !["selesai", "diambil", "dibatalkan"].includes(child.status))),
            perangkat: {
                ...tiket.perangkat,
                customer: enrichedCustomer
            },
            warranty_status: getWarrantyStatus(tiket),
            sla_status: getSlaStatus(tiket)
        }));
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Membuat tiket servis baru (termasuk Kredensial Perangkat, SOP Checklist, Permission, SLA & Defect Map)
async function create(req, res) {
    try {
        const { 
            perangkat_id, 
            teknisi_id, 
            keluhan, 
            kelengkapan, 
            kelengkapan_detail, 
            checklist_intake, 
            tipe_kunci, 
            password_perangkat,
            izin_bongkar,
            izin_akses_os,
            izin_backup_mandiri,
            batasan_izin,
            kondisi_fisik,
            spesifikasi_awal,
            prioritas_pelanggan,
            defect_map,
            sla_paket,
            target_selesai_at
        } = req.body;

        const perangkat = await prisma.perangkat.findUnique({
            where: { id: Number(perangkat_id) },
            include: { customer: { select: { id: true, is_active: true } } }
        });
        if (!perangkat) {
            return res.status(404).json({ message: "Perangkat tidak ditemukan" });
        }
        if (perangkat.customer && perangkat.customer.is_active === false) {
            return res.status(400).json({ message: "Pelanggan pemilik perangkat ini sudah dinonaktifkan/diarsipkan" });
        }

        if (teknisi_id && !hasPermission(req.authorization, "tickets.assign")) {
            return res.status(403).json({ message: "Tidak memiliki hak untuk menugaskan teknisi" });
        }
        if (teknisi_id) {
            const tech = await prisma.user.findUnique({
                where: { id: Number(teknisi_id) },
                select: { id: true, is_active: true }
            });
            if (!tech || tech.is_active === false) {
                return res.status(400).json({ message: "Teknisi yang dipilih tidak ditemukan atau sudah nonaktif" });
            }
        }

        if (req.body.registration_id && !/^\d+$/.test(String(req.body.registration_id))) {
            return res.status(400).json({ message: "ID pendaftaran tidak valid" });
        }
        let registrationId = req.body.registration_id ? Number(req.body.registration_id) : null;
        let registrationDetails = null;
        if (registrationId) {
            registrationDetails = await prisma.customerRegistration.findFirst({
                where: { id: registrationId, perangkat_id: perangkat.id, status: "accepted", ticket_id: null },
                select: { id: true, harapan: true }
            });
            if (!registrationDetails) return res.status(400).json({ message: "Pendaftaran pelanggan tidak cocok atau sudah diproses" });
        } else {
            registrationDetails = await prisma.customerRegistration.findFirst({
                where: { perangkat_id: perangkat.id, status: "accepted", ticket_id: null },
                select: { id: true, harapan: true }, orderBy: { submitted_at: "desc" }
            });
            registrationId = registrationDetails?.id || null;
        }

        // Validasi: pastikan perangkat tidak sedang memiliki tiket aktif yang masih berjalan (ongoing)
        const ongoingTicket = await prisma.tiketServis.findFirst({
            where: {
                perangkat_id: Number(perangkat_id),
                status: {
                    in: ["diterima", "didiagnosis", "menunggu_persetujuan", "disetujui", "dalam_perbaikan", "selesai"]
                }
            },
            select: { id: true, nomor_tiket: true, status: true }
        });
        if (ongoingTicket) {
            return res.status(400).json({
                message: `Perangkat ini masih memiliki tiket servis yang sedang berjalan (${ongoingTicket.nomor_tiket}) dengan status '${ongoingTicket.status}'. Unit harus diambil atau diselesaikan terlebih dahulu sebelum dapat dibuatkan tiket baru.`
            });
        }

        // Process uploaded files or parse existing body if any
        let initialFotoKondisi = null;
        if (req.body.foto_kondisi && (!req.files || req.files.length === 0)) {
            try {
                initialFotoKondisi = typeof req.body.foto_kondisi === 'string' ? JSON.parse(req.body.foto_kondisi) : req.body.foto_kondisi;
            } catch (e) {
                initialFotoKondisi = null;
            }
        }

        // Parse intake checklist if stringified
        let parsedIntake = null;
        if (checklist_intake) {
            parsedIntake = typeof checklist_intake === 'string' ? JSON.parse(checklist_intake) : checklist_intake;
        }

        let parsedKelengkapanDetail = null;
        if (kelengkapan_detail) {
            parsedKelengkapanDetail = typeof kelengkapan_detail === 'string' ? JSON.parse(kelengkapan_detail) : kelengkapan_detail;
        }

        let parsedDefectMap = null;
        if (defect_map) {
            parsedDefectMap = typeof defect_map === 'string' ? JSON.parse(defect_map) : defect_map;
        }

        // Parse boolean permission flags from form-data
        const parsedIzinBongkar = izin_bongkar !== undefined ? (izin_bongkar === true || izin_bongkar === 'true' || izin_bongkar === '1') : true;
        const parsedIzinAksesOs = izin_akses_os !== undefined ? (izin_akses_os === true || izin_akses_os === 'true' || izin_akses_os === '1') : true;
        const parsedIzinBackup = izin_backup_mandiri !== undefined ? (izin_backup_mandiri === true || izin_backup_mandiri === 'true' || izin_backup_mandiri === '1') : true;

        const selectedSlaPaket = (sla_paket || "reguler").toLowerCase();
        const calculatedTargetPengecekan = calculateSlaPengecekanTarget(new Date(), selectedSlaPaket);
        const calculatedTargetSelesai = target_selesai_at 
            ? new Date(target_selesai_at) 
            : calculateSlaPengerjaanTarget(new Date(), selectedSlaPaket);

        const tiket = await createWithNextBpbs(prisma, (nomor_tiket) => {
            let currentFotoKondisi = initialFotoKondisi;
            if (req.files && req.files.length > 0) {
                currentFotoKondisi = relocateTicketMedia(req.files, nomor_tiket, "MASUK");
            }

            return prisma.tiketServis.create({
                data: {
                    nomor_tiket,
                    perangkat_id: Number(perangkat_id),
                    teknisi_id: teknisi_id ? Number(teknisi_id) : null,
                    keluhan,
                    harapan_pelanggan: registrationDetails?.harapan || null,
                    kelengkapan,
                    kelengkapan_detail: parsedKelengkapanDetail,
                    foto_kondisi: currentFotoKondisi && currentFotoKondisi.length > 0 ? JSON.stringify(currentFotoKondisi) : null,
                    checklist_intake: parsedIntake,
                    tipe_kunci: tipe_kunci || "Tidak Ada",
                    password_perangkat: password_perangkat || null,
                    izin_bongkar: parsedIzinBongkar,
                    izin_akses_os: parsedIzinAksesOs,
                    izin_backup_mandiri: parsedIzinBackup,
                    batasan_izin: batasan_izin || null,
                    kondisi_fisik: kondisi_fisik || "Bersih",
                    spesifikasi_awal: spesifikasi_awal || null,
                    prioritas_pelanggan: prioritas_pelanggan || "Standar",
                    defect_map: parsedDefectMap,
                    sla_paket: selectedSlaPaket,
                    target_pengecekan_at: calculatedTargetPengecekan,
                    target_selesai_at: calculatedTargetSelesai,
                    status: "diterima",
                },
                include: {
                    perangkat: { include: { customer: true } },
                    teknisi: { select: { id: true, nama: true, foto_profile: true, spesialisasi: true } },
                },
            });
        });

        if (registrationId) {
            try {
                await prisma.customerRegistration.updateMany({
                    where: { id: registrationId, perangkat_id: perangkat.id, ticket_id: null },
                    data: { ticket_id: tiket.id }
                });
            } catch (linkError) {
                console.error("Ticket created but registration link failed", { ticketId: tiket.id, registrationId, linkError });
            }
        }

        // Broadcast real-time SSE event
        broadcast("tiket:created", { 
            id: tiket.id, 
            nomor_tiket: tiket.nomor_tiket, 
            status: tiket.status,
            customer_nama: tiket.perangkat?.customer?.nama
        });
        broadcast("dashboard:refresh");

        return res.status(201).json({ 
            message: "Tiket servis berhasil dibuat", 
            data: formatTicketSpecialtyMetadata({
                ...tiket,
                warranty_status: getWarrantyStatus(tiket),
                sla_status: getSlaStatus(tiket)
            })
        });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Memperbarui tiket servis (status, teknisi, checklist, kredensial, garansi, izin SOP, SLA & Defect Map)
async function update(req, res) {
    try {
        const { 
            status, 
            teknisi_id, 
            keluhan, 
            kelengkapan,
            harapan_pelanggan,
            catatan_admin, 
            kategori_perbaikan, 
            durasi_garansi, 
            checklist_intake, 
            checklist_qc, 
            tips_perawatan, 
            kelengkapan_detail, 
            tipe_kunci, 
            password_perangkat,
            izin_bongkar,
            izin_akses_os,
            izin_backup_mandiri,
            batasan_izin,
            kondisi_fisik,
            spesifikasi_awal,
            prioritas_pelanggan,
            defect_map,
            sla_paket,
            target_pengecekan_at,
            target_selesai_at,
            disetujui_at,
            alasan_batal,
            catatan_batal,
            biaya_pembatalan,
            status_part_bekas,
            catatan_part_bekas
        } = req.body;
        const id = Number(req.params.id);

        const tiket = await prisma.tiketServis.findUnique({ where: { id } });
        if (!tiket) {
            return res.status(404).json({ message: "Tiket servis tidak ditemukan" });
        }

        // Restriksi role Teknisi:
        // Hanya boleh membuka detail tiket yang:
        // 1. Sedang dihandle oleh dirinya sendiri (tiket.teknisi_id === req.user.id)
        // 2. Tiket yang belum di-assign ke siapapun (tiket.teknisi_id === null)
        if (!hasPermission(req.authorization, "tickets.view_all")) {
            const isMyTicket = Number(tiket.teknisi_id) === Number(req.user.id);
            const isUnassignedPool = !tiket.teknisi_id && !["selesai", "diambil", "dibatalkan"].includes(tiket.status);
            if (!isMyTicket && !isUnassignedPool) {
                return res.status(403).json({ message: "Anda tidak memiliki akses ke tiket servis ini." });
            }
        }

        if (teknisi_id !== undefined && !hasPermission(req.authorization, "tickets.assign") && tiket.teknisi_id && Number(tiket.teknisi_id) !== Number(req.user.id)) {
            return res.status(403).json({ message: "Tiket sudah ditugaskan. Hak mengambil tiket hanya berlaku untuk tiket kosong." });
        }

        // Validasi transisi status
        if (status && status !== tiket.status) {
            const allowed = STATUS_TRANSITIONS[tiket.status] || [];
            if (!allowed.includes(status)) {
                return res.status(400).json({
                    message: `Transisi status tidak valid: ${tiket.status} → ${status}`,
                });
            }

            // Permission middleware authorizes the stage; finishing still requires a repair log.
            if (status === "selesai") {
                    const logPerbaikan = await prisma.logPerbaikan.findFirst({
                        where: { tiket_id: id, fase: "Perbaikan" }
                    });
                    if (!logPerbaikan) {
                        return res.status(400).json({
                            message: "Proteksi: Anda harus menambahkan minimal satu Log Perbaikan sebelum dapat menyelesaikan tiket ini.",
                        });
                    }
            }
        }

        // RBAC: Teknisi hanya boleh ambil alih jika kosong, dan hanya boleh edit tiket sendiri
        if (!hasPermission(req.authorization, "tickets.view_all")) {
            if (teknisi_id !== undefined && teknisi_id !== null && Number(teknisi_id) !== Number(req.user.id) && !hasPermission(req.authorization, "tickets.assign")) {
                return res.status(403).json({ message: "Akses ditolak: Anda tidak bisa menugaskan tiket ke teknisi lain." });
            }
            if (tiket.teknisi_id && Number(tiket.teknisi_id) !== Number(req.user.id)) {
                return res.status(403).json({ message: "Akses ditolak: Ini bukan tiket Anda." });
            }
        }

        // Lock enforcement untuk status selesai / diambil / dibatalkan
        const isLocked = ["selesai", "diambil", "dibatalkan"].includes(tiket.status);
        if (isLocked) {
            const hasTechnicalEdits = 
                checklist_qc !== undefined ||
                checklist_intake !== undefined ||
                izin_bongkar !== undefined ||
                izin_akses_os !== undefined ||
                izin_backup_mandiri !== undefined ||
                batasan_izin !== undefined ||
                kondisi_fisik !== undefined ||
                spesifikasi_awal !== undefined ||
                prioritas_pelanggan !== undefined ||
                tipe_kunci !== undefined ||
                password_perangkat !== undefined ||
                defect_map !== undefined ||
                keluhan !== undefined ||
                kelengkapan !== undefined ||
                harapan_pelanggan !== undefined ||
                kelengkapan_detail !== undefined;

            const isTransitioningToDiambil = tiket.status === "selesai" && status === "diambil";

            if (hasTechnicalEdits && !isTransitioningToDiambil) {
                return res.status(400).json({
                    message: "Data checklist, protokol layanan, dan data teknis unit telah dikunci karena servis telah selesai/diambil."
                });
            }

            if (["diambil", "dibatalkan"].includes(tiket.status) && (status_part_bekas !== undefined || catatan_part_bekas !== undefined)) {
                return res.status(400).json({
                    message: "Status serah terima suku cadang bekas telah final dan tidak dapat diubah lagi."
                });
            }
        }

        // Validasi perubahan data intake (keluhan, kelengkapan, harapan pelanggan)
        let nextKeluhan;
        if (keluhan !== undefined) {
            const trimmedKeluhan = String(keluhan ?? "").trim();
            if (trimmedKeluhan.length < 10 || trimmedKeluhan.length > 1000) {
                return res.status(400).json({
                    message: "Keluhan pelanggan harus antara 10 hingga 1000 karakter.",
                });
            }
            nextKeluhan = trimmedKeluhan;
        }

        let nextKelengkapan;
        if (kelengkapan !== undefined) {
            const trimmedKelengkapan = String(kelengkapan ?? "").trim();
            if (trimmedKelengkapan.length > 500) {
                return res.status(400).json({
                    message: "Kelengkapan perangkat maksimal 500 karakter.",
                });
            }
            nextKelengkapan = trimmedKelengkapan || null;
        }

        let nextHarapan;
        if (harapan_pelanggan !== undefined) {
            const trimmedHarapan = String(harapan_pelanggan ?? "").trim();
            if (trimmedHarapan.length > 500) {
                return res.status(400).json({
                    message: "Harapan pelanggan maksimal 500 karakter.",
                });
            }
            nextHarapan = trimmedHarapan || null;
        }

        if (teknisi_id !== undefined && teknisi_id) {
            const tech = await prisma.user.findUnique({
                where: { id: Number(teknisi_id) },
                select: { id: true, is_active: true }
            });
            if (!tech || tech.is_active === false) {
                return res.status(400).json({ message: "Teknisi yang dipilih tidak ditemukan atau sudah nonaktif" });
            }
        }

        const updateData = {
            status: status || undefined,
            teknisi_id: teknisi_id !== undefined ? (teknisi_id ? Number(teknisi_id) : null) : undefined,
            keluhan: nextKeluhan !== undefined ? nextKeluhan : undefined,
            kelengkapan: nextKelengkapan !== undefined ? nextKelengkapan : undefined,
            harapan_pelanggan: nextHarapan !== undefined ? nextHarapan : undefined,
            kategori_perbaikan: kategori_perbaikan !== undefined ? kategori_perbaikan : undefined,
            durasi_garansi: durasi_garansi !== undefined ? durasi_garansi : undefined,
            checklist_intake: checklist_intake !== undefined ? (typeof checklist_intake === 'string' ? JSON.parse(checklist_intake) : checklist_intake) : undefined,
            checklist_qc: checklist_qc !== undefined ? (typeof checklist_qc === 'string' ? JSON.parse(checklist_qc) : checklist_qc) : undefined,
            tips_perawatan: tips_perawatan !== undefined ? tips_perawatan : undefined,
            kelengkapan_detail: kelengkapan_detail !== undefined ? (typeof kelengkapan_detail === 'string' ? JSON.parse(kelengkapan_detail) : kelengkapan_detail) : undefined,
            tipe_kunci: tipe_kunci !== undefined ? tipe_kunci : undefined,
            password_perangkat: password_perangkat !== undefined ? password_perangkat : undefined,
            izin_bongkar: izin_bongkar !== undefined ? (izin_bongkar === true || izin_bongkar === 'true' || izin_bongkar === '1') : undefined,
            izin_akses_os: izin_akses_os !== undefined ? (izin_akses_os === true || izin_akses_os === 'true' || izin_akses_os === '1') : undefined,
            izin_backup_mandiri: izin_backup_mandiri !== undefined ? (izin_backup_mandiri === true || izin_backup_mandiri === 'true' || izin_backup_mandiri === '1') : undefined,
            batasan_izin: batasan_izin !== undefined ? batasan_izin : undefined,
            kondisi_fisik: kondisi_fisik !== undefined ? kondisi_fisik : undefined,
            spesifikasi_awal: spesifikasi_awal !== undefined ? spesifikasi_awal : undefined,
            prioritas_pelanggan: prioritas_pelanggan !== undefined ? prioritas_pelanggan : undefined,
            alasan_batal: alasan_batal !== undefined ? alasan_batal : undefined,
            catatan_batal: catatan_batal !== undefined ? catatan_batal : undefined,
            biaya_pembatalan: biaya_pembatalan !== undefined ? (biaya_pembatalan ? Number(biaya_pembatalan) : 0) : undefined,
            status_part_bekas: status_part_bekas !== undefined ? status_part_bekas : undefined,
            catatan_part_bekas: catatan_part_bekas !== undefined ? catatan_part_bekas : undefined,
        };

        if (defect_map !== undefined) {
            updateData.defect_map = typeof defect_map === 'string' ? JSON.parse(defect_map) : defect_map;
        }

        if (req.body.foto_selesai !== undefined) {
            updateData.foto_selesai = typeof req.body.foto_selesai === 'string' ? req.body.foto_selesai : JSON.stringify(req.body.foto_selesai);
        }
        if (req.body.foto_diagnosis !== undefined) {
            updateData.foto_diagnosis = typeof req.body.foto_diagnosis === 'string' ? req.body.foto_diagnosis : JSON.stringify(req.body.foto_diagnosis);
        }
        if (req.body.foto_handover !== undefined) {
            updateData.foto_handover = typeof req.body.foto_handover === 'string' ? req.body.foto_handover : JSON.stringify(req.body.foto_handover);
        }

        const effectiveSlaPaket = sla_paket || tiket.sla_paket || "reguler";

        if (sla_paket !== undefined) {
            updateData.sla_paket = sla_paket;
            if (!target_pengecekan_at && ["diterima", "didiagnosis"].includes(status || tiket.status)) {
                updateData.target_pengecekan_at = calculateSlaPengecekanTarget(tiket.created_at, sla_paket);
            }
            if (!target_selesai_at && ["disetujui", "dalam_perbaikan"].includes(status || tiket.status)) {
                updateData.target_selesai_at = calculateSlaPengerjaanTarget(tiket.disetujui_at || new Date(), sla_paket);
            }
        }

        if (target_pengecekan_at !== undefined) {
            updateData.target_pengecekan_at = target_pengecekan_at ? new Date(target_pengecekan_at) : null;
        }

        if (target_selesai_at !== undefined) {
            updateData.target_selesai_at = target_selesai_at ? new Date(target_selesai_at) : null;
        }

        if (disetujui_at !== undefined) {
            updateData.disetujui_at = disetujui_at ? new Date(disetujui_at) : null;
        }

        // Transisi status operasional SLA:
        // 1. Masuk ke 'disetujui' atau 'dalam_perbaikan': ACC dari pelanggan telah diterima
        //    SLA Pengerjaan Servis dimulai dari waktu persetujuan
        if ((status === "disetujui" || status === "dalam_perbaikan") && !["disetujui", "dalam_perbaikan", "selesai", "diambil"].includes(tiket.status)) {
            const approvalDate = updateData.disetujui_at || new Date();
            updateData.disetujui_at = approvalDate;
            if (!target_selesai_at) {
                updateData.target_selesai_at = calculateSlaPengerjaanTarget(approvalDate, effectiveSlaPaket);
            }
        } else if (status === "menunggu_persetujuan" && tiket.status !== "menunggu_persetujuan") {
            // Unit masuk idle menunggu customer: SLA Pengerjaan belum dimulai
            updateData.disetujui_at = null;
        }

        // Jika status diubah menjadi selesai dan sebelumnya bukan selesai, set completed_at
        if (status === "selesai" && tiket.status !== "selesai") {
            updateData.completed_at = new Date();
            // Catat log otomatis saat unit selesai dikerjakan & lolos QC
            await prisma.logPerbaikan.create({
                data: {
                    tiket_id: id,
                    fase: "Selesai",
                    catatan: `[Unit Selesai] Pengerjaan teknisi dan verifikasi QC telah selesai. Unit dinyatakan siap diambil oleh pelanggan.`,
                },
            });
        } else if (status && !["selesai", "diambil"].includes(status) && tiket.status === "selesai") {
            // Jika dikembalikan ke status sebelum selesai (mis. kembali ke dalam_perbaikan)
            updateData.completed_at = null;
            updateData.last_reminder_sent = 0;
        }

        // Proteksi QC: Status diambil wajib lolos uji QC Pra-Penyerahan (passed_qc: true)
        if (status === "diambil") {
            const incomingQc = checklist_qc !== undefined 
                ? (typeof checklist_qc === 'string' ? JSON.parse(checklist_qc) : checklist_qc)
                : null;
            const existingQc = tiket.checklist_qc 
                ? (typeof tiket.checklist_qc === 'string' ? JSON.parse(tiket.checklist_qc) : tiket.checklist_qc)
                : null;
            const passedQc = Boolean(incomingQc?.passed_qc ?? existingQc?.passed_qc);

            if (!passedQc) {
                return res.status(400).json({
                    message: "Proteksi QC: Unit wajib melewati Checklist QC Pra-Penyerahan (passed_qc: true) sebelum status dapat diubah menjadi 'diambil'.",
                });
            }

            // Proteksi Unit Pinjaman: Status diambil wajib memastikan seluruh unit pinjaman sudah dikembalikan
            const activeLoan = await prisma.loanerRecord.findFirst({
                where: {
                    tiket_id: id,
                    status: "aktif"
                },
                include: { loaner_device: true }
            });
            if (activeLoan) {
                return res.status(400).json({
                    message: `Proteksi Unit Pinjaman: Pelanggan masih meminjam unit cadangan [${activeLoan.loaner_device?.kode_unit || 'LOAN'} - ${activeLoan.loaner_device?.nama || 'Unit Pinjaman'}]. Harap proses pengembalian unit pinjaman di menu Pinjaman sebelum menyerahkan unit utama.`,
                });
            }

            // Proteksi Invoice: Unit yang diambil wajib memiliki invoice resmi yang sudah diterbitkan (kecuali tiket klaim garansi gratis)
            if (!tiket.is_garansi_claim) {
                const existingInvoice = await prisma.invoice.findUnique({
                    where: { tiket_id: id }
                });
                if (!existingInvoice) {
                    return res.status(400).json({
                        message: "Proteksi Penyerahan: Invoice/faktur resmi belum diterbitkan oleh kasir untuk tiket ini. Terbitkan faktur terlebih dahulu sebelum unit dapat diserahkan ke pelanggan.",
                    });
                }
            }
        }

        // Catat log pembatalan dan restorasi stok suku cadang secara atomik jika tiket dibatalkan
        let updated = null;
        if (status === "dibatalkan" && tiket.status !== "dibatalkan") {
            const reason = alasan_batal || tiket.alasan_batal || "Dibatalkan";
            const note = catatan_batal || tiket.catatan_batal || "";
            const fee = biaya_pembatalan !== undefined ? Number(biaya_pembatalan) : (tiket.biaya_pembatalan || 0);

            let restoredPromoId = null;
            updated = await prisma.$transaction(async (tx) => {
                // Restorasi stok suku cadang yang pernah dialokasikan pada tiket ini & hapus record alokasi agar tidak bisa dobel
                const usedParts = await tx.penggunaanSparepart.findMany({
                    where: { tiket_id: id },
                    include: { sparepart: true }
                });

                if (usedParts.length > 0) {
                    for (const up of usedParts) {
                        await tx.sparepart.update({
                            where: { id: up.sparepart_id },
                            data: { stok: { increment: up.jumlah } }
                        });
                    }
                    await tx.penggunaanSparepart.deleteMany({ where: { tiket_id: id } });
                    await tx.logPerbaikan.create({
                        data: {
                            tiket_id: id,
                            fase: "Pembatalan",
                            catatan: `[Restorasi Suku Cadang] Pembatalan tiket mengembalikan ${usedParts.length} jenis suku cadang ke stok gudang: ${usedParts.map(p => `${p.sparepart?.nama || 'Part'} (${p.jumlah}x)`).join(', ')}.`
                        }
                    });
                }

                // Kompensasi kuota promo & kosongkan promotion_id pada invoice agar tidak terpotong 2x
                const linkedInvoice = await tx.invoice.findUnique({
                    where: { tiket_id: id },
                    include: { promotion: { select: { id: true, kode_promo: true, nama_promo: true } } },
                });
                if (linkedInvoice) {
                    if (linkedInvoice.promotion_id) {
                        await tx.promotion.updateMany({
                            where: { id: linkedInvoice.promotion_id, kuota_terpakai: { gt: 0 } },
                            data: { kuota_terpakai: { decrement: 1 } },
                        });
                        restoredPromoId = linkedInvoice.promotion_id;
                        await tx.logPerbaikan.create({
                            data: {
                                tiket_id: id,
                                fase: "Pembatalan",
                                catatan: `[Restorasi Kuota Promo] Kuota promo ${linkedInvoice.promotion?.kode_promo || linkedInvoice.promotion_id} dikembalikan otomatis akibat pembatalan tiket.`
                            }
                        });
                    }
                    await tx.invoice.update({
                        where: { id: linkedInvoice.id },
                        data: {
                            promotion_id: null,
                            diskon: 0,
                            status_pembayaran: "dibatalkan",
                        }
                    });
                }

                await tx.logPerbaikan.create({
                    data: {
                        tiket_id: id,
                        fase: "Pembatalan",
                        catatan: `[Tiket Dibatalkan] Alasan: ${reason}${note ? ' - ' + note : ''}${fee > 0 ? ` (Biaya Cek Batal: Rp ${fee.toLocaleString('id-ID')})` : ''}`,
                    },
                });

                return tx.tiketServis.update({
                    where: { id },
                    data: updateData,
                    include: {
                        perangkat: { include: { customer: true } },
                        teknisi: { select: { id: true, nama: true, foto_profile: true, spesialisasi: true } },
                    },
                });
            });

            if (restoredPromoId) {
                broadcast("marketing:updated", { id: restoredPromoId });
            }
        }

        // Catat log serah terima jika status diubah menjadi diambil
        if (status === "diambil" && tiket.status !== "diambil") {
            const signer = req.body.nama_penerima || tiket.perangkat?.customer?.nama || "Pelanggan";
            
            // Cek apakah ada foto handover yang baru saja diunggah
            let handoverFotoUrl = null;
            if (tiket.foto_handover) {
                try {
                    const photos = typeof tiket.foto_handover === 'string' ? JSON.parse(tiket.foto_handover) : tiket.foto_handover;
                    if (Array.isArray(photos) && photos.length > 0) {
                        handoverFotoUrl = photos[0];
                    }
                } catch (_) {}
            }

            await prisma.logPerbaikan.create({
                data: {
                    tiket_id: id,
                    fase: "Penyerahan Unit",
                    catatan: `[Handover Selesai] Unit telah resmi diserahkan kepada: ${signer}. Pelanggan membubuhkan tanda tangan serah terima dan foto verifikasi fisik unit.`,
                    foto_url: handoverFotoUrl,
                },
            });
        }

        // Jika status diubah menjadi diambil atau durasi_garansi diubah saat sudah diambil
        if (status === "diambil") {
            const pickupDate = tiket.tgl_diambil || new Date();
            updateData.tgl_diambil = pickupDate;
            if (!tiket.completed_at && !updateData.completed_at) {
                updateData.completed_at = pickupDate;
            }
            updateData.garansi_berakhir_at = calculateWarrantyExpiry(pickupDate, durasi_garansi || tiket.durasi_garansi);
        } else if (durasi_garansi && (tiket.status === "diambil" || status === "diambil")) {
            const pickupDate = tiket.tgl_diambil || new Date();
            updateData.garansi_berakhir_at = calculateWarrantyExpiry(pickupDate, durasi_garansi);
        }

        if (!updated) {
            updated = await prisma.tiketServis.update({
                where: { id },
                data: updateData,
                include: {
                    perangkat: { include: { customer: true } },
                    teknisi: { select: { id: true, nama: true, foto_profile: true, spesialisasi: true } },
                },
            });
        }

        // Catat jejak audit bila data intake (keluhan / kelengkapan / harapan) diubah
        const intakeChanges = [];
        const truncateSnippet = (val, max = 90) => {
            const s = String(val || "").replace(/\s+/g, " ").trim();
            if (!s) return "(kosong)";
            return s.length > max ? `${s.slice(0, max - 1)}…` : s;
        };
        if (nextKeluhan !== undefined && nextKeluhan !== (tiket.keluhan || "")) {
            intakeChanges.push(`Keluhan: "${truncateSnippet(tiket.keluhan)}" → "${truncateSnippet(nextKeluhan)}"`);
        }
        if (nextKelengkapan !== undefined && (nextKelengkapan || "") !== (tiket.kelengkapan || "")) {
            intakeChanges.push(`Kelengkapan: "${truncateSnippet(tiket.kelengkapan)}" → "${truncateSnippet(nextKelengkapan)}"`);
        }
        if (nextHarapan !== undefined && (nextHarapan || "") !== (tiket.harapan_pelanggan || "")) {
            intakeChanges.push(`Harapan: "${truncateSnippet(tiket.harapan_pelanggan)}" → "${truncateSnippet(nextHarapan)}"`);
        }
        if (intakeChanges.length > 0 && prisma.activityLog?.create) {
            await prisma.activityLog.create({
                data: {
                    user_id: req.user?.id || null,
                    user_nama: req.user?.nama || req.user?.username || "Staff",
                    action: `Memperbarui data intake Tiket #${updated.nomor_tiket} — ${intakeChanges.join(" | ")}`,
                    entity: `TiketServis #${updated.id}`,
                },
            }).catch(() => {});
        }

        // Insert log catatan admin if provided
        if (catatan_admin && hasPermission(req.authorization, "tickets.approval")) {
            await prisma.logPerbaikan.create({
                data: {
                    tiket_id: id,
                    fase: "Catatan Admin",
                    catatan: catatan_admin,
                },
            });
        }

        // Broadcast real-time SSE event
        broadcast("tiket:updated", { 
            id: updated.id, 
            nomor_tiket: updated.nomor_tiket, 
            status: updated.status,
            teknisi_id: updated.teknisi_id
        });
        broadcast("dashboard:refresh");

        return res.json({ 
            message: "Tiket servis berhasil diperbarui", 
            data: formatTicketSpecialtyMetadata({
                ...updated,
                warranty_status: getWarrantyStatus(updated),
                sla_status: getSlaStatus(updated)
            })
        });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Memperbarui visual defect map / goresan fisik tiket secara cepat
async function updateDefectMap(req, res) {
    try {
        const id = Number(req.params.id);
        const { defect_map } = req.body;

        const tiket = await prisma.tiketServis.findUnique({ where: { id } });
        if (!tiket) {
            return res.status(404).json({ message: "Tiket servis tidak ditemukan" });
        }

        // Restriksi role Teknisi:
        // Hanya boleh membuka detail tiket yang:
        // 1. Sedang dihandle oleh dirinya sendiri (tiket.teknisi_id === req.user.id)
        // 2. Tiket yang belum di-assign ke siapapun (tiket.teknisi_id === null)
        if (!hasPermission(req.authorization, "tickets.view_all")) {
            const isMyTicket = Number(tiket.teknisi_id) === Number(req.user.id);
            const isUnassignedPool = !tiket.teknisi_id && !["selesai", "diambil", "dibatalkan"].includes(tiket.status);
            if (!isMyTicket && !isUnassignedPool) {
                return res.status(403).json({ message: "Anda tidak memiliki akses ke tiket servis ini." });
            }
        }

        if (["selesai", "diambil", "dibatalkan"].includes(tiket.status)) {
            return res.status(400).json({ message: "Peta cacat fisik telah dikunci karena servis telah selesai/diambil." });
        }

        const parsedDefectMap = typeof defect_map === 'string' ? JSON.parse(defect_map) : defect_map;

        const updated = await prisma.tiketServis.update({
            where: { id },
            data: { defect_map: parsedDefectMap },
            select: { id: true, nomor_tiket: true, defect_map: true }
        });

        return res.json({ message: "Peta visual cacat fisik berhasil disimpan", data: updated });
    } catch (error) {
        return res.status(500).json({ message: "Gagal menyimpan peta cacat fisik", error: error.message });
    }
}

// Memperbarui status pengingat pengambilan barang
async function updateReminder(req, res) {
    try {
        const { last_reminder_sent } = req.body;
        const id = Number(req.params.id);

        const tiket = await prisma.tiketServis.findUnique({ where: { id } });
        if (!tiket) {
            return res.status(404).json({ message: "Tiket servis tidak ditemukan" });
        }

        // Restriksi role Teknisi:
        // Hanya boleh membuka detail tiket yang:
        // 1. Sedang dihandle oleh dirinya sendiri (tiket.teknisi_id === req.user.id)
        // 2. Tiket yang belum di-assign ke siapapun (tiket.teknisi_id === null)
        if (!hasPermission(req.authorization, "tickets.view_all")) {
            const isMyTicket = Number(tiket.teknisi_id) === Number(req.user.id);
            const isUnassignedPool = !tiket.teknisi_id && !["selesai", "diambil", "dibatalkan"].includes(tiket.status);
            if (!isMyTicket && !isUnassignedPool) {
                return res.status(403).json({ message: "Anda tidak memiliki akses ke tiket servis ini." });
            }
        }

        const updated = await prisma.tiketServis.update({
            where: { id },
            data: {
                last_reminder_sent: Number(last_reminder_sent),
            },
        });

        return res.json({ message: "Status pengingat berhasil diperbarui", data: updated });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Membuat tiket klaim garansi dari tiket lama yang sudah selesai/diambil
async function createWarrantyClaim(req, res) {
    try {
        const id = Number(req.params.id);
        const parentTiket = await prisma.tiketServis.findUnique({
            where: { id },
            include: { 
                perangkat: {
                    include: { customer: true }
                } 
            }
        });

        if (!parentTiket) {
            return res.status(404).json({ message: "Tiket asal tidak ditemukan" });
        }

        if (!["selesai", "diambil"].includes(parentTiket.status)) {
            return res.status(400).json({ message: "Klaim garansi hanya dapat dibuat dari tiket yang telah selesai atau diambil." });
        }

        const warrantyInfo = getWarrantyStatus(parentTiket);
        const statusNote = warrantyInfo?.isExpired 
            ? `[Klaim Luar Garansi / Kebijakan Toko: Masa garansi telah berakhir ${warrantyInfo.garansi_berakhir_at ? new Date(warrantyInfo.garansi_berakhir_at).toLocaleDateString('id-ID') : ''}]` 
            : `[Klaim Dalam Garansi Resmi: Sisa garansi ${warrantyInfo?.sisaHari} hari]`;

        const kategoriKlaim = req.body.kategori_klaim || "Kerusakan Berulang";
        const alasanKlaim = req.body.alasan || req.body.keluhan_detail || "Kerusakan kembali terjadi setelah unit diambil.";
        const kelengkapanKlaim = req.body.kelengkapan || parentTiket.kelengkapan;

        const claimTiket = await createWithNextBpbs(prisma, (nomor_tiket) => prisma.tiketServis.create({
            data: {
                nomor_tiket,
                perangkat_id: parentTiket.perangkat_id,
                teknisi_id: parentTiket.teknisi_id,
                keluhan: `[KLAIM GARANSI - ${kategoriKlaim}] ${alasanKlaim} (Ref Tiket: #${parentTiket.nomor_tiket})`,
                kelengkapan: kelengkapanKlaim,
                kelengkapan_detail: parentTiket.kelengkapan_detail,
                kondisi_fisik: parentTiket.kondisi_fisik,
                status: "diterima",
                is_garansi_claim: true,
                parent_tiket_id: parentTiket.id,
                durasi_garansi: parentTiket.durasi_garansi,
                sla_paket: "express"
            },
            include: {
                perangkat: { include: { customer: true } },
                teknisi: { select: { id: true, nama: true, foto_profile: true, spesialisasi: true } },
                parent_tiket: { select: { id: true, nomor_tiket: true } }
            }
        }));

        // Insert log item pada tiket baru
        await prisma.logPerbaikan.create({
            data: {
                tiket_id: claimTiket.id,
                fase: "Klaim Garansi",
                catatan: `Tiket klaim garansi diterbitkan berdasarkan tiket terdahulu #${parentTiket.nomor_tiket}. Kategori: ${kategoriKlaim}. ${statusNote}`
            }
        });

        // Insert log item catatan pada tiket lama agar riwayat re-work terpaut dua arah
        await prisma.logPerbaikan.create({
            data: {
                tiket_id: parentTiket.id,
                fase: "Klaim Garansi Masuk",
                catatan: `Pelanggan mengajukan klaim garansi servis ulang dengan tiket baru #${claimTiket.nomor_tiket}. Kategori: ${kategoriKlaim}. Alasan: ${alasanKlaim}`
            }
        });

        // Audit Trail Activity Anti-Fraud
        await recordActivity({
            req,
            action: `Menerbitkan tiket klaim garansi servis #${claimTiket.nomor_tiket} untuk unit ${parentTiket.perangkat?.merek} ${parentTiket.perangkat?.model} (Kategori: ${kategoriKlaim}, Ref Tiket: #${parentTiket.nomor_tiket})`,
            entity: "tiket"
        });

        // Broadcast real-time SSE event
        broadcast("tiket:created", { 
            id: claimTiket.id, 
            nomor_tiket: claimTiket.nomor_tiket, 
            is_garansi_claim: true,
            parent_tiket_id: parentTiket.id
        });
        broadcast("dashboard:refresh");

        return res.status(201).json({ message: "Tiket klaim garansi berhasil diterbitkan", data: claimTiket });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Mengambil tiket servis yang masa garansinya hampir berakhir (H-7 s/d H-0) untuk follow-up CRM
async function getExpiringWarranties(req, res) {
    try {
        const tikets = await prisma.tiketServis.findMany({
            where: {
                status: "diambil",
                tgl_diambil: { not: null }
            },
            include: {
                perangkat: { include: { customer: true } },
                teknisi: { select: { id: true, nama: true, foto_profile: true, spesialisasi: true } },
                invoice: { select: { id: true, total_biaya: true } }
            },
            orderBy: { garansi_berakhir_at: "asc" }
        });

        const expiringTikets = tikets
            .map(t => ({
                ...t,
                warranty_status: getWarrantyStatus(t)
            }))
            .filter(t => {
                return t.warranty_status && t.warranty_status.status === "aktif" && t.warranty_status.sisaHari <= 7 && t.warranty_status.sisaHari >= 0;
            })
            .sort((a, b) => (a.warranty_status.sisaHari - b.warranty_status.sisaHari));

        return res.json(expiringTikets);
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Menandai follow-up pengingat garansi telah dikirim
async function markWarrantyFollowUp(req, res) {
    try {
        const id = Number(req.params.id);
        const { catatan } = req.body;

        const tiket = await prisma.tiketServis.findUnique({ where: { id } });
        if (!tiket) {
            return res.status(404).json({ message: "Tiket servis tidak ditemukan" });
        }

        // Restriksi role Teknisi:
        // Hanya boleh membuka detail tiket yang:
        // 1. Sedang dihandle oleh dirinya sendiri (tiket.teknisi_id === req.user.id)
        // 2. Tiket yang belum di-assign ke siapapun (tiket.teknisi_id === null)
        if (!hasPermission(req.authorization, "tickets.view_all")) {
            const isMyTicket = Number(tiket.teknisi_id) === Number(req.user.id);
            const isUnassignedPool = !tiket.teknisi_id && !["selesai", "diambil", "dibatalkan"].includes(tiket.status);
            if (!isMyTicket && !isUnassignedPool) {
                return res.status(403).json({ message: "Anda tidak memiliki akses ke tiket servis ini." });
            }
        }

        // Catat follow-up ke ActivityLog dan LogPerbaikan tanpa merusak counter pengingat pengambilan barang
        await recordActivity({
            req,
            action: `Mengirim Follow-Up CRM Pengingat Garansi (H-3/H-7) ke pelanggan #${tiket.nomor_tiket}`,
            entity: "tiket"
        });

        const followUpLog = await prisma.logPerbaikan.create({
            data: {
                tiket_id: id,
                fase: "Follow-Up Garansi",
                catatan: `[CRM Garansi] ${catatan || 'Follow-up pengingat garansi terkirim via WhatsApp'}`
            }
        });

        return res.json({ 
            message: "Status follow-up garansi berhasil dicatat", 
            data: { ...tiket, follow_up_log: followUpLog } 
        });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Feature 5: Mengambil daftar tiket yang telah diambil >= 6 bulan (180 hari) s/d 1+ tahun untuk jadwal servis berkala (Periodic Maintenance Recall)
async function getMaintenanceDue(req, res) {
    try {
        const { minMonths } = req.query;
        const thresholdMonths = Number(minMonths) || 6; // default 6 bulan (180 hari)

        const now = new Date();
        const cutoffDate = new Date();
        cutoffDate.setDate(now.getDate() - (thresholdMonths * 30));

        const tikets = await prisma.tiketServis.findMany({
            where: {
                status: "diambil",
                tgl_diambil: {
                    not: null,
                    lte: cutoffDate
                }
            },
            include: {
                perangkat: {
                    include: { customer: true }
                },
                teknisi: {
                    select: { id: true, nama: true }
                },
                invoice: {
                    select: { id: true, total_biaya: true }
                },
                log_perbaikan: {
                    where: {
                        fase: "Follow-Up Servis Berkala"
                    },
                    orderBy: { created_at: "desc" },
                    take: 1
                }
            },
            orderBy: { tgl_diambil: "asc" }
        });

        const formatted = tikets.map(t => {
            const tglDiambil = new Date(t.tgl_diambil);
            const diffTime = Math.abs(now - tglDiambil);
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            const diffMonths = Math.floor(diffDays / 30);
            const isOverOneYear = diffMonths >= 12;

            // Tentukan rekomendasi layanan berkala berdasarkan kategori perbaikan sebelumnya
            let recommendedService = "Pembersihan Debu Kipas & Penggantian Pasta Termal (Deep Clean & Repaste)";
            const kat = (t.kategori_perbaikan || "").toLowerCase();
            if (kat.includes("thermal") || kat.includes("overheat") || kat.includes("kipas") || kat.includes("clean")) {
                recommendedService = "Ganti Pasta Termal & Pembersihan Sirkulasi Kipas (Cegah Overheat)";
            } else if (kat.includes("upgrade") || kat.includes("ssd") || kat.includes("ram") || kat.includes("storage")) {
                recommendedService = "Pemeriksaan Kesehatan S.M.A.R.T SSD/Storage & Optimalisasi Sistem";
            } else if (kat.includes("engsel") || kat.includes("casing") || kat.includes("body")) {
                recommendedService = "Pengecekan Kekencangan Baut Casing & Pelumasan Engsel Layar";
            }

            const lastLog = t.log_perbaikan?.[0] || null;

            return {
                id: t.id,
                nomor_tiket: t.nomor_tiket,
                perangkat_id: t.perangkat_id,
                merek: t.perangkat?.merek,
                model: t.perangkat?.model,
                jenis_perangkat: t.perangkat?.jenis_perangkat,
                serial_number: t.perangkat?.serial_number,
                customer_id: t.perangkat?.customer?.id,
                customer_nama: t.perangkat?.customer?.nama,
                customer_phone: t.perangkat?.customer?.nomor_telepon,
                customer_personality: t.perangkat?.customer?.tipe_kepribadian || "Netral",
                kategori_perbaikan: t.kategori_perbaikan || "Umum",
                keluhan_lama: t.keluhan,
                teknisi_nama: t.teknisi?.nama || "Teknisi Toko",
                tgl_diambil: t.tgl_diambil,
                diff_days: diffDays,
                diff_months: diffMonths,
                urgency: isOverOneYear ? "urgent_1y" : "routine_6m", // >= 12 bulan (Kritis/Mendesak) vs 6-11 bulan (Rutin)
                recommended_service: recommendedService,
                is_follow_up_sent: Boolean(lastLog),
                last_follow_up_at: lastLog?.created_at || null,
                last_follow_up_note: lastLog?.catatan || null
            };
        });

        return res.json({
            items: formatted,
            total_due: formatted.length,
            urgent_count: formatted.filter(f => f.urgency === "urgent_1y").length,
            routine_count: formatted.filter(f => f.urgency === "routine_6m").length
        });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan saat memuat jadwal servis berkala", error: error.message });
    }
}

// Menandai pengingat servis berkala telah dikirim
async function markMaintenanceFollowUp(req, res) {
    try {
        const id = Number(req.params.id);
        const { catatan } = req.body;

        const tiket = await prisma.tiketServis.findUnique({
            where: { id },
            include: { perangkat: { include: { customer: true } } }
        });

        if (!tiket) {
            return res.status(404).json({ message: "Tiket servis tidak ditemukan" });
        }

        // Restriksi role Teknisi:
        // Hanya boleh membuka detail tiket yang:
        // 1. Sedang dihandle oleh dirinya sendiri (tiket.teknisi_id === req.user.id)
        // 2. Tiket yang belum di-assign ke siapapun (tiket.teknisi_id === null)
        if (!hasPermission(req.authorization, "tickets.view_all")) {
            const isMyTicket = Number(tiket.teknisi_id) === Number(req.user.id);
            const isUnassignedPool = !tiket.teknisi_id && !["selesai", "diambil", "dibatalkan"].includes(tiket.status);
            if (!isMyTicket && !isUnassignedPool) {
                return res.status(403).json({ message: "Anda tidak memiliki akses ke tiket servis ini." });
            }
        }

        await recordActivity({
            req,
            action: `Mengirim Pengingat Servis Berkala ke ${tiket.perangkat?.customer?.nama || 'Pelanggan'} (${tiket.perangkat?.merek} ${tiket.perangkat?.model}) #${tiket.nomor_tiket}`,
            entity: "tiket"
        });

        const followUpLog = await prisma.logPerbaikan.create({
            data: {
                tiket_id: id,
                fase: "Follow-Up Servis Berkala",
                catatan: `[CRM Servis Berkala] ${catatan || 'Pengingat perawatan berkala terkirim via WhatsApp'}`
            }
        });

        return res.json({
            message: "Status pengingat servis berkala berhasil dicatat",
            data: { ...tiket, follow_up_log: followUpLog }
        });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Feature: Mengambil daftar tiket selesai yang belum diambil (Unclaimed Devices)
async function getUnclaimedDue(req, res) {
    try {
        const now = new Date();
        const tikets = await prisma.tiketServis.findMany({
            where: {
                status: "selesai"
            },
            include: {
                perangkat: {
                    include: { customer: true }
                },
                teknisi: {
                    select: { id: true, nama: true }
                },
                invoice: {
                    select: { id: true, total_biaya: true }
                },
                log_perbaikan: {
                    where: {
                        fase: { in: ["Pengingat Pengambilan", "Follow-Up Pengambilan"] }
                    },
                    orderBy: { created_at: "desc" },
                    take: 1
                }
            },
            orderBy: { completed_at: "asc" }
        });

        const formatted = tikets.map(t => {
            const completedDate = t.completed_at ? new Date(t.completed_at) : new Date(t.created_at);
            const diffTime = Math.abs(now - completedDate);
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

            let stage = "routine";
            let stageLabel = "Siap Diambil (< 14 Hari)";
            let recommendedReminder = 0;
            if (diffDays >= 90) {
                stage = "critical_3m";
                stageLabel = "Kritis (≥ 3 Bulan)";
                recommendedReminder = 3;
            } else if (diffDays >= 60) {
                stage = "warning_2m";
                stageLabel = "Peringatan (≥ 2 Bulan)";
                recommendedReminder = 2;
            } else if (diffDays >= 30) {
                stage = "notice_1m";
                stageLabel = "Perhatian (≥ 1 Bulan)";
                recommendedReminder = 1;
            } else if (diffDays >= 14) {
                stage = "notice_14d";
                stageLabel = "Menumpuk (≥ 14 Hari)";
                recommendedReminder = 1;
            }

            const lastLog = t.log_perbaikan?.[0] || null;

            return {
                id: t.id,
                nomor_tiket: t.nomor_tiket,
                perangkat_id: t.perangkat_id,
                merek: t.perangkat?.merek,
                model: t.perangkat?.model,
                jenis_perangkat: t.perangkat?.jenis_perangkat,
                customer_id: t.perangkat?.customer?.id,
                customer_nama: t.perangkat?.customer?.nama,
                customer_phone: t.perangkat?.customer?.nomor_telepon,
                customer_personality: t.perangkat?.customer?.tipe_kepribadian || "Netral",
                completed_at: t.completed_at || t.created_at,
                diff_days: diffDays,
                stage,
                stage_label: stageLabel,
                last_reminder_sent: t.last_reminder_sent || 0,
                recommended_reminder: recommendedReminder,
                total_biaya: t.invoice?.total_biaya || 0,
                is_follow_up_sent: Boolean(lastLog),
                last_follow_up_at: lastLog?.created_at || null,
                last_follow_up_note: lastLog?.catatan || null
            };
        });

        return res.json({
            items: formatted,
            total_unclaimed: formatted.length,
            aging_count: formatted.filter(f => f.diff_days >= 14).length,
            critical_count: formatted.filter(f => f.diff_days >= 30).length
        });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan saat memuat data unit belum diambil", error: error.message });
    }
}

// Menandai pengingat pengambilan unit telah dikirim
async function markUnclaimedFollowUp(req, res) {
    try {
        const id = Number(req.params.id);
        const { reminder_level, catatan } = req.body;

        const tiket = await prisma.tiketServis.findUnique({
            where: { id },
            include: { perangkat: { include: { customer: true } } }
        });

        if (!tiket) {
            return res.status(404).json({ message: "Tiket tidak ditemukan" });
        }

        const newReminderLevel = Number(reminder_level) || ((tiket.last_reminder_sent || 0) + 1);

        const updated = await prisma.tiketServis.update({
            where: { id },
            data: {
                last_reminder_sent: newReminderLevel
            }
        });

        await recordActivity({
            req,
            action: `Mengirim Pengingat Pengambilan Unit ke ${tiket.perangkat?.customer?.nama || 'Pelanggan'} (${tiket.perangkat?.merek} ${tiket.perangkat?.model}) #${tiket.nomor_tiket}`,
            entity: "tiket"
        });

        const followUpLog = await prisma.logPerbaikan.create({
            data: {
                tiket_id: id,
                fase: "Pengingat Pengambilan",
                catatan: `[CRM Pengambilan Unit] ${catatan || `Pengingat pengambilan tahap ${newReminderLevel} terkirim via WhatsApp`}`
            }
        });

        return res.json({
            message: "Pengingat pengambilan unit berhasil dicatat",
            data: { ...updated, follow_up_log: followUpLog }
        });
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Upload Foto Selesai / Pengerjaan (Maksimal 15)
async function uploadFotoSelesai(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "ID tiket tidak valid" });
        }
        const tiket = await prisma.tiketServis.findUnique({ where: { id } });
        if (!tiket) {
            return res.status(404).json({ message: "Tiket tidak ditemukan" });
        }
        if (!hasPermission(req.authorization, "tickets.view_all") && tiket.teknisi_id !== req.user.id) {
            return res.status(403).json({ message: "Anda tidak memiliki akses untuk mengubah foto tiket ini" });
        }
        if (["diambil", "dibatalkan"].includes(tiket.status)) {
            return res.status(400).json({ message: "Foto selesai tidak dapat diubah karena tiket sudah ditutup" });
        }

        let newUrls = [];
        if (req.files && req.files.length > 0) {
            newUrls = relocateTicketMedia(req.files, tiket.nomor_tiket, "SELESAI");
        }

        let existing = [];
        if (req.body.replace !== 'true' && tiket.foto_selesai) {
            try {
                existing = typeof tiket.foto_selesai === 'string' ? JSON.parse(tiket.foto_selesai) : tiket.foto_selesai;
            } catch (e) {
                existing = [];
            }
        }

        const combined = [...existing, ...newUrls].slice(0, 15);

        const updated = await prisma.tiketServis.update({
            where: { id },
            data: {
                foto_selesai: JSON.stringify(combined)
            }
        });

        return res.json({
            message: "Foto selesai servis berhasil diunggah",
            foto_selesai: combined,
            data: updated
        });
    } catch (err) {
        console.error("Gagal mengunggah foto selesai:", err);
        return res.status(500).json({ message: "Gagal mengunggah foto selesai", error: err.message });
    }
}

// Upload Foto Serah Terima / Handover (Maksimal 5)
async function uploadFotoHandover(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "ID tiket tidak valid" });
        }
        const tiket = await prisma.tiketServis.findUnique({ where: { id } });
        if (!tiket) {
            return res.status(404).json({ message: "Tiket tidak ditemukan" });
        }
        if (!hasPermission(req.authorization, "tickets.view_all") && !hasPermission(req.authorization, "tickets.handover") && tiket.teknisi_id !== req.user.id) {
            return res.status(403).json({ message: "Anda tidak memiliki akses untuk mengubah foto handover tiket ini" });
        }
        if (tiket.status === "dibatalkan") {
            return res.status(400).json({ message: "Foto handover tidak dapat diunggah pada tiket yang dibatalkan" });
        }

        let newUrls = [];
        if (req.files && req.files.length > 0) {
            newUrls = relocateTicketMedia(req.files, tiket.nomor_tiket, "HANDOVER");
        }

        let existing = [];
        if (req.body.replace !== 'true' && tiket.foto_handover) {
            try {
                existing = typeof tiket.foto_handover === 'string' ? JSON.parse(tiket.foto_handover) : tiket.foto_handover;
            } catch (e) {
                existing = [];
            }
        }

        const combined = [...existing, ...newUrls].slice(0, 5);

        const updated = await prisma.tiketServis.update({
            where: { id },
            data: {
                foto_handover: JSON.stringify(combined)
            }
        });

        // Update foto_url pada log Penyerahan Unit jika sudah ada atau buat entri terlampir
        if (newUrls.length > 0) {
            const lastHandoverLog = await prisma.logPerbaikan.findFirst({
                where: { tiket_id: id, fase: "Penyerahan Unit" },
                orderBy: { id: "desc" }
            });
            if (lastHandoverLog && !lastHandoverLog.foto_url) {
                await prisma.logPerbaikan.update({
                    where: { id: lastHandoverLog.id },
                    data: { foto_url: newUrls[0] }
                });
            }
        }

        return res.json({
            message: "Foto bukti serah terima berhasil diunggah",
            foto_handover: combined,
            data: updated
        });
    } catch (err) {
        console.error("Gagal mengunggah foto serah terima:", err);
        return res.status(500).json({ message: "Gagal mengunggah foto serah terima", error: err.message });
    }
}

// Upload Foto Diagnosis (Maksimal 25)
async function uploadFotoDiagnosis(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "ID tiket tidak valid" });
        }
        const tiket = await prisma.tiketServis.findUnique({ where: { id }, include: { diagnosis: true } });
        if (!tiket) {
            return res.status(404).json({ message: "Tiket tidak ditemukan" });
        }
        if (!hasPermission(req.authorization, "tickets.view_all") && tiket.teknisi_id !== req.user.id) {
            return res.status(403).json({ message: "Anda tidak memiliki akses untuk mengubah foto diagnosis tiket ini" });
        }
        if (["diambil", "dibatalkan"].includes(tiket.status)) {
            return res.status(400).json({ message: "Foto diagnosis tidak dapat diubah karena tiket sudah ditutup" });
        }

        let newUrls = [];
        if (req.files && req.files.length > 0) {
            newUrls = relocateTicketMedia(req.files, tiket.nomor_tiket, "DIAGNOSA");
        }

        let existing = [];
        if (req.body.replace !== 'true' && tiket.foto_diagnosis) {
            try {
                existing = typeof tiket.foto_diagnosis === 'string' ? JSON.parse(tiket.foto_diagnosis) : tiket.foto_diagnosis;
            } catch (e) {
                existing = [];
            }
        }

        const combined = [...existing, ...newUrls].slice(0, 25);
        const stringified = JSON.stringify(combined);

        await prisma.tiketServis.update({
            where: { id },
            data: {
                foto_diagnosis: stringified
            }
        });

        if (tiket.diagnosis) {
            await prisma.diagnosis.update({
                where: { tiket_id: id },
                data: {
                    foto_diagnosis: stringified
                }
            });
        }

        return res.json({
            message: "Foto diagnosis berhasil diunggah",
            foto_diagnosis: combined
        });
    } catch (err) {
        console.error("Gagal mengunggah foto diagnosis:", err);
        return res.status(500).json({ message: "Gagal mengunggah foto diagnosis", error: err.message });
    }
}

// Fitur: Revisi ACC Pelanggan Pasca Selesai
// Mengembalikan tiket dari status 'selesai' ke 'menunggu_persetujuan'
// Memerlukan konfirmasi teks 'REVISI', alasan revisi, dan dibatasi maksimal 1x per tiket
async function revisiAcc(req, res) {
    try {
        const id = Number(req.params.id);
        const { alasan_revisi, konfirmasi_teks } = req.body;

        const tiket = await prisma.tiketServis.findUnique({
            where: { id },
            include: {
                perangkat: {
                    include: { customer: true }
                }
            }
        });

        if (!tiket) {
            return res.status(404).json({ message: "Tiket servis tidak ditemukan" });
        }

        // Restriksi role Teknisi jika bukan teknisi penanggung jawab
        if (!hasPermission(req.authorization, "tickets.view_all") && tiket.teknisi_id && tiket.teknisi_id !== req.user.id) {
            return res.status(403).json({ message: "Akses ditolak: Anda bukan teknisi penanggung jawab tiket ini." });
        }

        // 1. Validasi status harus 'selesai'
        if (tiket.status !== "selesai") {
            return res.status(400).json({
                message: `Hanya tiket dengan status 'selesai' yang dapat diajukan revisi ACC. Status tiket saat ini: '${tiket.status}'.`
            });
        }

        // 2. Validasi kuota revisi: Maksimal 1x revisi ACC
        if (tiket.is_revisi_acc || (tiket.jml_revisi_acc && tiket.jml_revisi_acc >= 1)) {
            return res.status(400).json({
                message: "Tiket servis ini sudah pernah melakukan 1x revisi ACC. Sesuai kebijakan SOP bengkel, kuota revisi ACC dibatasi maksimal 1 kali per tiket."
            });
        }

        // 3. Validasi teks konfirmasi keselamatan: 'REVISI'
        if (!konfirmasi_teks || konfirmasi_teks.trim().toUpperCase() !== "REVISI") {
            return res.status(400).json({
                message: "Konfirmasi tidak cocok. Anda wajib mengetik kata 'REVISI' dengan benar untuk menyetujui pembatalan status selesai."
            });
        }

        // 4. Validasi alasan revisi
        if (!alasan_revisi || alasan_revisi.trim().length < 5) {
            return res.status(400).json({
                message: "Alasan revisi ACC wajib diisi dengan jelas (minimal 5 karakter)."
            });
        }

        const alasanBersih = alasan_revisi.trim();

        // 5. Eksekusi pengembalian tiket ke status menunggu_persetujuan secara atomik
        const claimed = await prisma.tiketServis.updateMany({
            where: { id, status: "selesai", is_revisi_acc: false },
            data: {
                status: "menunggu_persetujuan",
                is_revisi_acc: true,
                jml_revisi_acc: { increment: 1 },
                alasan_revisi_acc: alasanBersih,
                tgl_revisi_acc: new Date(),
                completed_at: null,
                disetujui_at: null,
                last_reminder_sent: 0
            }
        });
        if (claimed.count === 0) {
            return res.status(409).json({
                message: "Revisi ACC gagal: status tiket telah berubah atau kuota revisi sudah digunakan."
            });
        }
        const canViewInvoices = hasPermission(req.authorization, "invoices.view");
        const updatedTiket = await prisma.tiketServis.findUnique({
            where: { id },
            include: {
                perangkat: { include: { customer: true } },
                teknisi: { select: { id: true, nama: true, foto_profile: true, spesialisasi: true } },
                diagnosis: true,
                invoice: canViewInvoices
            }
        });

        // 6. Buat riwayat otomatis di LogPerbaikan
        await prisma.logPerbaikan.create({
            data: {
                tiket_id: id,
                fase: "Revisi ACC",
                catatan: `[REVISI ACC DITERBITKAN]: Status tiket dikembalikan dari 'Selesai' ke 'Menunggu Persetujuan' oleh ${req.user.nama || req.user.role}. Catatan revisi pelanggan: "${alasanBersih}".`
            }
        });

        // 7. Broadcast SSE update agar update secara live
        broadcast("tiket:updated", {
            tiketId: id,
            status: "menunggu_persetujuan",
            is_revisi_acc: true,
            message: `Tiket ${tiket.nomor_tiket} telah direvisi ACC dan kembali ke Menunggu Persetujuan.`
        });

        return res.json({
            message: `Revisi ACC berhasil diterbitkan. Status tiket ${tiket.nomor_tiket} kini kembali ke 'Menunggu Persetujuan'.`,
            tiket: updatedTiket
        });
    } catch (error) {
        console.error("Error revisiAcc:", error);
        return res.status(500).json({ message: "Terjadi kesalahan server", error: error.message });
    }
}

module.exports = { 
    getAll, 
    getById, 
    create, 
    update, 
    updateDefectMap,
    updateReminder, 
    createWarrantyClaim,
    getExpiringWarranties,
    markWarrantyFollowUp,
    getMaintenanceDue,
    markMaintenanceFollowUp,
    getUnclaimedDue,
    markUnclaimedFollowUp,
    uploadFotoSelesai,
    uploadFotoDiagnosis,
    uploadFotoHandover,
    revisiAcc
};
