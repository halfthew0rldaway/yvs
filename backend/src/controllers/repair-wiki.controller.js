const prisma = require("../config/database");
const { parsePagination, buildPaginationResponse } = require("../utils/pagination");
const { normalizeBrand, normalizeWikiCategory, normalizeText } = require("../utils/normalize");
const { hasPermission } = require("../services/authorization.service");

function canPublishPublicWiki(authorization) {
    return Boolean(authorization?.is_super_admin || hasPermission(authorization, "marketing.manage"));
}

function canManageInternalWiki(authorization) {
    return Boolean(authorization?.is_super_admin || hasPermission(authorization, "wiki.manage"));
}

function buildPublicSlugBase(judul) {
    const base = String(judul || "panduan-yvs")
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 120);
    return base || "panduan-yvs";
}

async function generateUniquePublicSlug(judul, excludeId = null) {
    const base = buildPublicSlugBase(judul);
    let candidate = base;
    for (let attempt = 0; attempt < 10; attempt++) {
        const existing = await prisma.repairWiki.findFirst({
            where: {
                public_slug: candidate,
                ...(excludeId ? { id: { not: excludeId } } : {})
            },
            select: { id: true }
        });
        if (!existing) return candidate;
        candidate = `${base}-${attempt + 2}`;
    }
    return `${base}-${Date.now().toString(36)}`;
}

// Mengambil seluruh entri wiki reparasi (dengan filter dan pagination)
async function getAll(req, res) {
    try {
        const { search, merek, kategori, tingkat_kesulitan, visibility, status } = req.query;
        const { isPaginated, page, limit, skip } = parsePagination(req.query);
        const canManage = canManageInternalWiki(req.authorization);
        const andConditions = [];

        if (status === "pending_review") {
            andConditions.push(canManage ? { status: "pending_review" } : { status: "pending_review", user_id: req.user?.id });
        } else if (status === "published") {
            andConditions.push({ status: "published" });
        } else if (!canManage) {
            andConditions.push({
                OR: [
                    { status: "published" },
                    ...(req.user?.id ? [{ status: "pending_review", user_id: req.user.id }] : [])
                ]
            });
        }

        if (visibility === "public") {
            andConditions.push({ is_public: true });
        } else if (visibility === "internal") {
            andConditions.push({ is_public: false });
        }

        if (merek && merek !== "all") {
            andConditions.push({ merek: { equals: merek } });
        }

        if (kategori && kategori !== "all") {
            andConditions.push({ kategori: { equals: kategori } });
        }

        if (tingkat_kesulitan && tingkat_kesulitan !== "all") {
            andConditions.push({ tingkat_kesulitan: { equals: tingkat_kesulitan } });
        }

        if (search && search.trim() !== "") {
            const q = search.trim();
            andConditions.push({
                OR: [
                    { judul: { contains: q } },
                    { gejala: { contains: q } },
                    { penyebab: { contains: q } },
                    { solusi_langkah: { contains: q } },
                    { komponen_terkait: { contains: q } },
                    { model_seri: { contains: q } },
                    { merek: { contains: q } },
                ]
            });
        }

        const where = andConditions.length ? { AND: andConditions } : {};

        const include = {
            user: { select: { id: true, nama: true, role: true } },
            brand: { select: { id: true, nama: true } }
        };

        const orderBy = { created_at: "desc" };

        if (!isPaginated) {
            const wikis = await prisma.repairWiki.findMany({
                where,
                include,
                orderBy
            });
            return res.json(wikis);
        }

        const [total, wikis] = await Promise.all([
            prisma.repairWiki.count({ where }),
            prisma.repairWiki.findMany({
                where,
                include,
                orderBy,
                skip,
                take: limit
            })
        ]);

        return res.json(buildPaginationResponse(wikis, total, page, limit));
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan saat memuat wiki reparasi", error: error.message });
    }
}

// Mengambil saran wiki otomatis berdasarkan merek & model perangkat tiket
async function getSuggestions(req, res) {
    try {
        const { merek, model: modelSeri, keluhan } = req.query;

        const whereConditions = [];

        if (merek && merek.trim() !== "") {
            whereConditions.push({ merek: { contains: merek.trim() } });
        }

        if (modelSeri && modelSeri.trim() !== "") {
            // Split model terms (e.g., "TUF Gaming FX505" -> ["TUF", "FX505"])
            const terms = modelSeri.trim().split(/\s+/).filter(t => t.length > 2);
            terms.forEach(term => {
                whereConditions.push({ model_seri: { contains: term } });
                whereConditions.push({ judul: { contains: term } });
            });
        }

        if (keluhan && keluhan.trim() !== "") {
            const keywords = keluhan.trim().split(/\s+/).filter(k => k.length > 3);
            keywords.slice(0, 3).forEach(kw => {
                whereConditions.push({ gejala: { contains: kw } });
            });
        }

        if (whereConditions.length === 0) {
            return res.json([]);
        }

        const wikis = await prisma.repairWiki.findMany({
            where: {
                status: "published",
                OR: whereConditions
            },
            include: {
                user: { select: { id: true, nama: true } },
                brand: { select: { id: true, nama: true } }
            },
            orderBy: { tingkat_sukses: "desc" },
            take: 6
        });

        return res.json(wikis);
    } catch (error) {
        return res.status(500).json({ message: "Gagal memuat saran wiki", error: error.message });
    }
}

// Mengambil detail satu entri wiki
async function getById(req, res) {
    try {
        const id = Number(req.params.id);
        const wiki = await prisma.repairWiki.findUnique({
            where: { id },
            include: {
                user: { select: { id: true, nama: true, role: true } },
                brand: { select: { id: true, nama: true } }
            }
        });

        if (!wiki) {
            return res.status(404).json({ message: "Catatan wiki reparasi tidak ditemukan" });
        }

        return res.json(wiki);
    } catch (error) {
        return res.status(500).json({ message: "Terjadi kesalahan", error: error.message });
    }
}

// Menambahkan entri wiki baru
async function create(req, res) {
    try {
        const {
            brand_id,
            merek,
            model_seri,
            kategori,
            judul,
            gejala,
            penyebab,
            solusi_langkah,
            komponen_terkait,
            tingkat_kesulitan,
            estimasi_waktu,
            tingkat_sukses,
            sumber_tiket_id,
            is_public,
            public_summary,
            target_persona
        } = req.body;

        if (!judul || !gejala || !solusi_langkah) {
            return res.status(400).json({ message: "Judul, Gejala, dan Langkah Solusi wajib diisi!" });
        }

        const canPublishInternal = canManageInternalWiki(req.authorization);
        const wantsPublic = canPublishInternal && (is_public === true || is_public === "true");
        if (wantsPublic && !canPublishPublicWiki(req.authorization)) {
            return res.status(403).json({
                message: "Hanya Admin atau Pimpinan yang berwenang menerbitkan artikel ke Portal Pelanggan. Simpan sebagai draft internal terlebih dahulu."
            });
        }

        const cleanMerek = merek ? normalizeBrand(merek) : null;
        const cleanKategori = normalizeWikiCategory(kategori);
        const cleanJudul = normalizeText(judul);
        const cleanSummary = public_summary ? String(public_summary).trim().slice(0, 320) : null;
        const cleanPersona = target_persona ? String(target_persona).trim().slice(0, 100) : null;
        const publicSlug = wantsPublic ? await generateUniquePublicSlug(cleanJudul) : null;
        const wikiStatus = canPublishInternal ? "published" : "pending_review";

        let resolvedBrandId = brand_id ? Number(brand_id) : null;
        if (!resolvedBrandId && cleanMerek) {
            const foundBrand = await prisma.brand.findFirst({
                where: { nama: cleanMerek }
            });
            if (foundBrand) resolvedBrandId = foundBrand.id;
        }

        const wiki = await prisma.repairWiki.create({
            data: {
                brand_id: resolvedBrandId,
                merek: cleanMerek,
                model_seri: model_seri ? normalizeText(model_seri) : "Umum",
                kategori: cleanKategori,
                judul: cleanJudul,
                gejala,
                penyebab: penyebab || null,
                solusi_langkah,
                komponen_terkait: komponen_terkait ? normalizeText(komponen_terkait) : null,
                tingkat_kesulitan: tingkat_kesulitan || "Menengah",
                estimasi_waktu: estimasi_waktu || "1-2 Jam",
                tingkat_sukses: tingkat_sukses ? Number(tingkat_sukses) : 90,
                sumber_tiket_id: sumber_tiket_id ? Number(sumber_tiket_id) : null,
                status: wikiStatus,
                is_public: wantsPublic,
                public_slug: publicSlug,
                public_summary: cleanSummary,
                target_persona: cleanPersona,
                published_at: wantsPublic ? new Date() : null,
                user_id: req.user.id
            },
            include: {
                user: { select: { id: true, nama: true } },
                brand: true
            }
        });

        await prisma.activityLog.create({
            data: {
                user_id: req.user.id,
                user_nama: req.user.nama || "User",
                action: `${wikiStatus === "pending_review" ? "Mengusulkan draft" : "Menambahkan"} panduan wiki reparasi: "${judul}" (${merek || "Umum"} ${model_seri || ""})`,
                entity: `Wiki #${wiki.id}`
            }
        });

        return res.status(201).json({
            message: wikiStatus === "pending_review"
                ? "Draft panduan wiki dikirim untuk ditinjau Kepala Teknisi/Admin"
                : "Panduan wiki berhasil disimpan",
            data: wiki
        });
    } catch (error) {
        return res.status(500).json({ message: "Gagal menyimpan panduan wiki", error: error.message });
    }
}

// Simpan solusi langsung dari tiket servis ke Wiki Reparasi Toko
async function createFromTicket(req, res) {
    try {
        const tiketId = Number(req.params.tiketId);
        if (!Number.isInteger(tiketId) || tiketId < 1) {
            return res.status(400).json({ message: "ID tiket tidak valid" });
        }
        const { judul, tingkat_kesulitan, komponen_terkait } = req.body;

        const tiket = await prisma.tiketServis.findUnique({
            where: { id: tiketId },
            include: {
                perangkat: { include: { customer: true } },
                diagnosis: true,
                log_perbaikan: { orderBy: { created_at: "desc" } }
            }
        });

        if (!tiket) {
            return res.status(404).json({ message: "Tiket servis tidak ditemukan" });
        }

        if (!hasPermission(req.authorization, "tickets.view_all") && tiket.teknisi_id !== req.user.id) {
            return res.status(403).json({ message: "Anda hanya dapat menyalin solusi dari tiket yang ditugaskan kepada Anda" });
        }

        if (!tiket.diagnosis && (!tiket.log_perbaikan || tiket.log_perbaikan.length === 0)) {
            return res.status(400).json({ message: "Tiket ini belum memiliki catatan diagnosis atau solusi perbaikan yang dapat disalin ke wiki." });
        }

        const logSolutions = (tiket.log_perbaikan || [])
            .filter(l => l.catatan && l.catatan.trim() !== "")
            .map(l => `[${l.fase}] ${l.catatan}`)
            .join("\n\n");

        const autoJudul = judul || `Solusi ${tiket.diagnosis?.masalah || tiket.keluhan || "Kerusakan"} pada ${tiket.perangkat.merek} ${tiket.perangkat.model}`;
        const autoGejala = tiket.keluhan || tiket.diagnosis?.masalah || "Gejala awal unit bermasalah";
        const autoPenyebab = tiket.diagnosis?.masalah || "Hasil pemeriksaan teknis";
        const autoSolusi = tiket.diagnosis?.solusi 
            ? `${tiket.diagnosis.solusi}\n\nRiwayat Catatan Teknisi:\n${logSolutions}`
            : (logSolutions || "Langkah-langkah perbaikan sesuai SOP teknisi.");

        // Cari brand matching
        const foundBrand = await prisma.brand.findFirst({
            where: { nama: { equals: tiket.perangkat.merek.trim() } }
        });

        const canPublishInternal = canManageInternalWiki(req.authorization);
        const wikiStatus = canPublishInternal ? "published" : "pending_review";

        const wiki = await prisma.repairWiki.create({
            data: {
                brand_id: foundBrand ? foundBrand.id : null,
                merek: tiket.perangkat.merek,
                model_seri: tiket.perangkat.model,
                kategori: tiket.kategori_perbaikan || "Motherboard / Power",
                judul: autoJudul,
                gejala: autoGejala,
                penyebab: autoPenyebab,
                solusi_langkah: autoSolusi,
                komponen_terkait: komponen_terkait || null,
                tingkat_kesulitan: tingkat_kesulitan || "Menengah",
                estimasi_waktu: "1-2 Jam",
                tingkat_sukses: 95,
                sumber_tiket_id: tiket.id,
                status: wikiStatus,
                user_id: req.user.id
            },
            include: {
                user: { select: { id: true, nama: true } },
                brand: true
            }
        });

        await prisma.activityLog.create({
            data: {
                user_id: req.user.id,
                user_nama: req.user.nama || "User",
                action: `${wikiStatus === "pending_review" ? "Mengusulkan draft" : "Mengonversi"} solusi Tiket #${tiket.nomor_tiket} menjadi Pustaka Wiki: "${wiki.judul}"`,
                entity: `Wiki #${wiki.id}`
            }
        });

        return res.status(201).json({
            message: wikiStatus === "pending_review"
                ? "Usulan solusi tiket dikirim ke antrean review Kepala Teknisi!"
                : "Berhasil menyimpan solusi tiket ke Pustaka Wiki Toko!",
            data: wiki
        });
    } catch (error) {
        return res.status(500).json({ message: "Gagal menyimpan solusi ke wiki", error: error.message });
    }
}

// Memperbarui entri wiki
async function update(req, res) {
    try {
        const id = Number(req.params.id);
        const {
            merek,
            model_seri,
            kategori,
            judul,
            gejala,
            penyebab,
            solusi_langkah,
            komponen_terkait,
            tingkat_kesulitan,
            estimasi_waktu,
            tingkat_sukses,
            is_public,
            public_summary,
            target_persona
        } = req.body;

        const existing = await prisma.repairWiki.findUnique({ where: { id } });
        if (!existing) {
            return res.status(404).json({ message: "Entri wiki tidak ditemukan" });
        }

        let nextIsPublic = undefined;
        let nextSlug = undefined;
        let nextPublishedAt = undefined;
        if (is_public !== undefined) {
            const requestedPublic = is_public === true || is_public === "true";
            if (requestedPublic !== Boolean(existing.is_public)) {
                if (!canPublishPublicWiki(req.authorization)) {
                    return res.status(403).json({
                        message: "Hanya Admin atau Pimpinan yang dapat mengubah status publikasi Portal Pelanggan."
                    });
                }
                nextIsPublic = requestedPublic;
                if (requestedPublic) {
                    nextSlug = existing.public_slug || await generateUniquePublicSlug(judul || existing.judul, id);
                    nextPublishedAt = existing.published_at || new Date();
                }
            }
        }

        const updated = await prisma.repairWiki.update({
            where: { id },
            data: {
                merek: merek !== undefined ? (merek ? normalizeBrand(merek) : null) : undefined,
                model_seri: model_seri !== undefined ? (model_seri ? normalizeText(model_seri) : null) : undefined,
                kategori: kategori !== undefined ? (kategori ? normalizeWikiCategory(kategori) : undefined) : undefined,
                judul: judul !== undefined ? (judul ? normalizeText(judul) : undefined) : undefined,
                gejala: gejala !== undefined ? gejala : undefined,
                penyebab: penyebab !== undefined ? penyebab : undefined,
                solusi_langkah: solusi_langkah !== undefined ? solusi_langkah : undefined,
                komponen_terkait: komponen_terkait !== undefined ? (komponen_terkait ? normalizeText(komponen_terkait) : null) : undefined,
                tingkat_kesulitan: tingkat_kesulitan !== undefined ? tingkat_kesulitan : undefined,
                estimasi_waktu: estimasi_waktu !== undefined ? estimasi_waktu : undefined,
                tingkat_sukses: tingkat_sukses !== undefined ? Number(tingkat_sukses) : undefined,
                is_public: nextIsPublic,
                public_slug: nextSlug,
                published_at: nextPublishedAt,
                public_summary: public_summary !== undefined ? (public_summary ? String(public_summary).trim().slice(0, 320) : null) : undefined,
                target_persona: target_persona !== undefined ? (target_persona ? String(target_persona).trim().slice(0, 100) : null) : undefined,
            },
            include: {
                user: { select: { id: true, nama: true } },
                brand: true
            }
        });

        return res.json({ message: "Panduan wiki berhasil diperbarui", data: updated });
    } catch (error) {
        return res.status(500).json({ message: "Gagal memperbarui wiki", error: error.message });
    }
}

// Menghapus entri wiki
async function remove(req, res) {
    try {
        const id = Number(req.params.id);
        const existing = await prisma.repairWiki.findUnique({ where: { id } });
        if (!existing) {
            return res.status(404).json({ message: "Entri wiki tidak ditemukan" });
        }

        await prisma.repairWiki.delete({ where: { id } });

        await prisma.activityLog.create({
            data: {
                user_id: req.user.id,
                user_nama: req.user.nama || "User",
                action: `Menghapus panduan wiki: "${existing.judul}"`,
                entity: `Wiki #${id}`
            }
        });

        return res.json({ message: "Panduan wiki berhasil dihapus" });
    } catch (error) {
        return res.status(500).json({ message: "Gagal menghapus wiki", error: error.message });
    }
}

// Menyetujui & menerbitkan draft usulan wiki teknisi (Kepala Teknisi / Admin)
async function approve(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "ID entri wiki tidak valid" });
        }
        const existing = await prisma.repairWiki.findUnique({ where: { id } });
        if (!existing) {
            return res.status(404).json({ message: "Entri wiki tidak ditemukan" });
        }
        const updated = await prisma.repairWiki.update({
            where: { id },
            data: { status: "published" },
            include: {
                user: { select: { id: true, nama: true } },
                brand: true
            }
        });
        await prisma.activityLog.create({
            data: {
                user_id: req.user.id,
                user_nama: req.user.nama || "User",
                action: `Menyetujui & menerbitkan draft Repair Wiki: "${updated.judul}"`,
                entity: `Wiki #${id}`
            }
        }).catch(() => {});
        return res.json({ message: "Draft wiki disetujui & diterbitkan", data: updated });
    } catch (error) {
        return res.status(500).json({ message: "Gagal menyetujui draft wiki", error: error.message });
    }
}

module.exports = {
    getAll,
    getSuggestions,
    getById,
    create,
    createFromTicket,
    approve,
    update,
    remove
};

