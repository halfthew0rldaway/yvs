const prisma = require("../config/database");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const { normalizePhone, normalizeEmail, normalizeName, normalizeApplicantSource } = require("../utils/normalize");
const { parsePagination, buildPaginationResponse } = require("../utils/pagination");
const {
    REFERENCE_STATUSES,
    TRIAL_STATUSES,
    RECOMMENDATION_VALUES,
    evaluateRecruitmentScore,
    sanitizeOnboardingDocs,
    summarizeOnboardingDocs,
} = require("../utils/recruitmentScoring");

const JOB_STATES = ["Draft", "Aktif", "Ditutup"];
const JOB_PRIORITIES = ["Tinggi", "Normal", "Rendah"];
const APPLICANT_STATES = ["Baru Masuk", "Screening", "Tes Logika & Teknis", "Wawancara / Trial", "Diterima", "Ditolak", "Mengundurkan Diri"];
const SCORE_FIELDS = ["skor_penyaringan", "skor_wawancara", "skor_logika", "skor_teknis", "skor_praktik", "skor_attitude", "skor_sop", "nilai_uji_coba"];
const PUBLIC_JOB_FIELDS = {
    id: true, kode_posisi: true, judul_posisi: true, departemen: true, tipe_kerja: true, lokasi: true,
    jumlah_kebutuhan: true, prioritas: true, deskripsi: true, kualifikasi: true, gaji_min: true, gaji_max: true
};
const ACCOUNT_FIELDS = { id: true, nama: true, username: true, email: true, role: true };
const APPLICANT_RELATIONS = {
    job_posting: { select: { id: true, kode_posisi: true, judul_posisi: true, departemen: true } },
    user_hired: { select: ACCOUNT_FIELDS }
};

function reject(status, message) {
    throw Object.assign(new Error(message), { status });
}

function action(handler, message) {
    return async (req, res) => {
        try {
            return await handler(req, res);
        } catch (error) {
            if (error.status) return res.status(error.status).json({ success: false, message: error.message });
            if (error.code === "P2025") return res.status(404).json({ success: false, message: "Data rekrutmen tidak ditemukan." });
            if (["P2002", "P2003", "P2034"].includes(error.code)) {
                return res.status(409).json({ success: false, message: "Data sudah ada, masih digunakan, atau baru berubah. Muat ulang dan coba lagi." });
            }
            console.error("Recruitment:", error.code || error.name);
            return res.status(500).json({ success: false, message });
        }
    };
}

function idOf(value) {
    if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > 2147483647) {
        reject(400, "ID rekrutmen tidak valid.");
    }
    return Number(value);
}

function text(value, label, max, required = false) {
    const clean = typeof value === "string" ? value.trim() : "";
    if ((value != null && typeof value !== "string") || clean.length > max || (required && !clean)) {
        reject(400, `${label} tidak valid.`);
    }
    return clean || null;
}

function number(value, label, max) {
    if (value === "" || value == null) return 0;
    if (!/^\d+$/.test(String(value)) || Number(value) > max) reject(400, `${label} tidak valid.`);
    return Number(value);
}

function choice(value, allowed, label) {
    if (!allowed.includes(value)) reject(400, `${label} tidak valid.`);
    return value;
}

function link(value, label) {
    const clean = text(value, label, 255);
    if (!clean) return null;
    try {
        const url = new URL(clean);
        if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return clean;
    } catch {}
    return reject(400, `${label} harus menggunakan tautan HTTP atau HTTPS yang valid.`);
}

function getJobChanges(body, current) {
    const changes = {};
    for (const [field, label, max, required] of [
        ["kode_posisi", "Kode posisi", 30], ["judul_posisi", "Judul posisi", 150, true],
        ["departemen", "Departemen", 100, true], ["tipe_kerja", "Tipe kerja", 100, true],
        ["lokasi", "Lokasi", 191, true], ["nomor_kontak", "Nomor kontak", 50],
        ["atasan_langsung", "Atasan langsung", 100], ["deskripsi", "Deskripsi", 20000],
        ["kualifikasi", "Kualifikasi", 20000], ["iklan_template", "Teks iklan", 20000]
    ]) {
        if (body[field] !== undefined || (!current && ["judul_posisi", "departemen"].includes(field))) {
            changes[field] = text(body[field], label, max, required);
        }
    }
    if (changes.kode_posisi) changes.kode_posisi = changes.kode_posisi.toUpperCase();
    if (body.jumlah_kebutuhan !== undefined) {
        changes.jumlah_kebutuhan = Math.max(1, number(body.jumlah_kebutuhan, "Jumlah kebutuhan", 100) || 1);
    }
    if (body.prioritas !== undefined) {
        changes.prioritas = choice(body.prioritas, JOB_PRIORITIES, "Prioritas lowongan");
    }
    for (const field of ["gaji_min", "gaji_max"]) {
        if (body[field] !== undefined) changes[field] = number(body[field], "Gaji", 2147483647);
    }
    const minimum = changes.gaji_min ?? current?.gaji_min ?? 0;
    const maximum = changes.gaji_max ?? current?.gaji_max ?? 0;
    if (maximum && minimum > maximum) reject(400, "Gaji minimum harus lebih kecil atau sama dengan maksimum.");
    if (body.status !== undefined) changes.status = choice(body.status, JOB_STATES, "Status lowongan");
    else if (!current) changes.status = "Draft";
    if (body.is_public !== undefined) {
        if (typeof body.is_public !== "boolean") reject(400, "Status publikasi tidak valid.");
        changes.is_public = body.is_public;
    }
    if (body.external_links !== undefined) {
        if (!Array.isArray(body.external_links) || body.external_links.length > 20) reject(400, "Daftar tautan tidak valid.");
        changes.external_links = body.external_links.map(item => ({
            platform: text(item?.platform, "Nama platform", 80) || "Lowongan",
            url: link(item?.url, "Tautan lowongan")
        })).filter(item => item.url);
    }
    return changes;
}

function getContactChanges(body, creating) {
    const changes = {};
    if (creating || body.nama_lengkap !== undefined) changes.nama_lengkap = normalizeName(text(body.nama_lengkap, "Nama lengkap", 150, true));
    if (creating || body.nomor_telepon !== undefined) {
        const phone = text(body.nomor_telepon, "Nomor telepon", 50, true);
        const normalized = normalizePhone(phone);
        if (!/^[+\d()\s.-]+$/.test(phone) || !/^0\d{8,13}$/.test(normalized)) reject(400, "Nomor telepon tidak valid.");
        changes.nomor_telepon = normalized;
    }
    if (body.email !== undefined) {
        const email = normalizeEmail(text(body.email, "Email", 150) || "");
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) reject(400, "Email tidak valid.");
        changes.email = email || null;
    }
    if (body.alamat !== undefined) changes.alamat = text(body.alamat, "Alamat", 255);
    if (body.pendidikan !== undefined) changes.pendidikan = text(body.pendidikan, "Pendidikan", 100);
    if (body.nama_sekolah !== undefined) changes.nama_sekolah = text(body.nama_sekolah, "Nama sekolah/kampus", 150);
    if (body.jurusan !== undefined) changes.jurusan = text(body.jurusan, "Jurusan", 150);
    if (body.tahun_lulus !== undefined) {
        const yr = number(body.tahun_lulus, "Tahun lulus", 2100);
        changes.tahun_lulus = yr > 1950 ? yr : null;
    }
    if (body.lulusan_baru !== undefined) changes.lulusan_baru = Boolean(body.lulusan_baru);
    if (body.pengalaman_thn !== undefined) changes.pengalaman_thn = number(body.pengalaman_thn, "Pengalaman kerja", 70);
    if (body.resume_url !== undefined) changes.resume_url = link(body.resume_url, "Tautan CV");
    if (body.portofolio_url !== undefined) changes.portofolio_url = link(body.portofolio_url, "Tautan portofolio");
    if (body.profil_detail && typeof body.profil_detail === "object" && !Array.isArray(body.profil_detail)) {
        const cleanProfile = {};
        for (const [k, maxLen] of [
            ["kota", 100], ["pengalaman_kerja_detail", 3000], ["keahlian_teknis", 3000],
            ["sertifikasi", 1000], ["motivasi", 3000], ["kepribadian_cara_kerja", 2000],
            ["keterampilan_nonteknis", 1000]
        ]) {
            if (body.profil_detail[k] !== undefined) {
                const v = text(body.profil_detail[k], k, maxLen);
                if (v) cleanProfile[k] = v;
            }
        }
        if (Object.keys(cleanProfile).length > 0) changes.profil_detail = cleanProfile;
    }
    return changes;
}

async function generateCandidateCode(tx) {
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    const prefix = `KA-${ymd}-`;
    const latest = await tx.applicant.findFirst({
        where: { kode_kandidat: { startsWith: prefix } },
        orderBy: { kode_kandidat: "desc" },
        select: { kode_kandidat: true },
    });
    let seq = 1;
    if (latest?.kode_kandidat) {
        const last = parseInt(latest.kode_kandidat.split("-").pop(), 10);
        if (!Number.isNaN(last)) seq = last + 1;
    }
    return `${prefix}${String(seq).padStart(3, "0")}`;
}

const getOverviewStats = action(async (req, res) => {
    const now = new Date();
    const [groups, sources, recommendations, docRows, activeJobs, onboarded, overdueInterviews, interviews] = await Promise.all([
        prisma.applicant.groupBy({ by: ["status"], _count: { id: true } }),
        prisma.applicant.groupBy({ by: ["sumber_lamaran"], _count: { id: true } }),
        prisma.applicant.groupBy({ by: ["rekomendasi"], _count: { id: true } }),
        prisma.applicant.findMany({ select: { dokumen_onboarding: true } }),
        prisma.jobPosting.count({ where: { status: "Aktif" } }),
        prisma.applicant.count({ where: { user_id_hired: { not: null } } }),
        prisma.applicant.count({ where: { status: "Wawancara / Trial", interview_at: { lt: now } } }),
        prisma.applicant.findMany({
            where: { status: "Wawancara / Trial", interview_at: { gte: now } },
            select: { id: true, kode_kandidat: true, nama_lengkap: true, interview_at: true, interview_location: true, job_posting: { select: { judul_posisi: true } } },
            orderBy: [{ interview_at: "asc" }, { id: "asc" }], take: 12
        })
    ]);
    const byStatus = Object.fromEntries(groups.map(group => [group.status, group._count.id]));
    const byRec = Object.fromEntries(recommendations.map(r => [r.rekomendasi, r._count.id]));
    const docStats = { Lengkap: 0, "Dalam Proses": 0, "Belum Dimulai": 0, Ditolak: 0 };
    for (const row of docRows) {
        const summary = summarizeOnboardingDocs(row.dokumen_onboarding);
        docStats[summary.status] = (docStats[summary.status] || 0) + 1;
    }
    const sourceTotals = new Map();
    for (const source of sources) {
        const name = normalizeApplicantSource(source.sumber_lamaran);
        sourceTotals.set(name, (sourceTotals.get(name) || 0) + source._count.id);
    }
    res.json({ success: true, data: {
        total_pelamar: groups.reduce((total, group) => total + group._count.id, 0),
        baru_masuk: byStatus["Baru Masuk"] || 0,
        screening: byStatus.Screening || 0,
        tes_teknis: byStatus["Tes Logika & Teknis"] || 0,
        trial_wawancara: byStatus["Wawancara / Trial"] || 0,
        diterima: byStatus.Diterima || 0,
        ditolak: byStatus.Ditolak || 0,
        mengundurkan_diri: byStatus["Mengundurkan Diri"] || 0,
        onboarded, lowongan_aktif: activeJobs,
        rekomendasi_stats: {
            sangat_direkomendasikan: byRec["Sangat Direkomendasikan"] || 0,
            direkomendasikan: byRec["Direkomendasikan"] || 0,
            ditahan: byRec["Ditahan"] || 0,
            tidak_direkomendasikan: byRec["Tidak Direkomendasikan"] || 0,
        },
        dokumen_stats: docStats,
        sumber_stats: [...sourceTotals].map(([sumber, total]) => ({ sumber, total })),
        interviews, overdue_interviews: overdueInterviews
    } });
}, "Gagal memuat statistik rekrutmen.");

const getJobPostings = action(async (req, res) => {
    const data = await prisma.jobPosting.findMany({
        include: { _count: { select: { pelamar: true } } }, orderBy: [{ created_at: "desc" }, { id: "desc" }]
    });
    res.json({ success: true, data });
}, "Gagal memuat daftar lowongan.");

const getJobById = action(async (req, res) => {
    const data = await prisma.jobPosting.findUnique({
        where: { id: idOf(req.params.id) }, include: { _count: { select: { pelamar: true } } }
    });
    if (!data) reject(404, "Lowongan tidak ditemukan.");
    res.json({ success: true, data });
}, "Gagal memuat detail lowongan.");

const createJobPosting = action(async (req, res) => {
    const data = await prisma.jobPosting.create({ data: getJobChanges(req.body || {}) });
    res.status(201).json({ success: true, message: "Lowongan berhasil dibuat.", data });
}, "Gagal membuat lowongan.");

const updateJobPosting = action(async (req, res) => {
    const id = idOf(req.params.id);
    const current = await prisma.jobPosting.findUnique({ where: { id } });
    if (!current) reject(404, "Lowongan tidak ditemukan.");
    const data = await prisma.jobPosting.update({ where: { id }, data: getJobChanges(req.body || {}, current) });
    res.json({ success: true, message: "Lowongan berhasil diperbarui.", data });
}, "Gagal memperbarui lowongan.");

const deleteJobPosting = action(async (req, res) => {
    const id = idOf(req.params.id);
    const result = await prisma.jobPosting.deleteMany({ where: { id, pelamar: { none: {} } } });
    if (!result.count) {
        if (!await prisma.jobPosting.findUnique({ where: { id }, select: { id: true } })) reject(404, "Lowongan tidak ditemukan.");
        reject(409, "Tutup lowongan agar riwayat lamaran tetap tersimpan.");
    }
    res.json({ success: true, message: "Lowongan berhasil dihapus." });
}, "Gagal menghapus lowongan.");

const getApplicants = action(async (req, res) => {
    const { job_id, status, search, sumber, rekomendasi } = req.query;
    const where = {};
    if (job_id && job_id !== "all") where.job_posting_id = idOf(job_id);
    if (status && status !== "all") where.status = choice(status, APPLICANT_STATES, "Status pelamar");
    if (sumber && sumber !== "all") where.sumber_lamaran = text(sumber, "Sumber lamaran", 100, true);
    if (rekomendasi && rekomendasi !== "all") where.rekomendasi = choice(rekomendasi, RECOMMENDATION_VALUES, "Rekomendasi");
    const query = text(search, "Pencarian", 150);
    if (query) {
        where.OR = ["kode_kandidat", "nama_lengkap", "nomor_telepon", "email", "pendidikan", "nama_sekolah", "jurusan", "sumber_lamaran"].map(field => ({
            [field]: { contains: query }
        }));
        if (/^[+\d()\s.-]+$/.test(query)) {
            const phone = normalizePhone(query);
            if (phone && phone !== query) where.OR.push({ nomor_telepon: { contains: phone } });
        }
    }
    const { page, limit, skip } = parsePagination(req.query, 25);
    const [rows, total] = await Promise.all([
        prisma.applicant.findMany({ where, include: APPLICANT_RELATIONS, take: limit, skip, orderBy: [{ created_at: "desc" }, { id: "desc" }] }),
        prisma.applicant.count({ where })
    ]);
    res.json({ success: true, total, ...buildPaginationResponse(rows, total, page, limit) });
}, "Gagal memuat daftar pelamar.");

const getApplicantById = action(async (req, res) => {
    const data = await prisma.applicant.findUnique({ where: { id: idOf(req.params.id) }, include: APPLICANT_RELATIONS });
    if (!data) reject(404, "Pelamar tidak ditemukan.");
    res.json({ success: true, data });
}, "Gagal memuat detail pelamar.");

async function recordApplicant(jobId, body, publicApplication) {
    const contact = getContactChanges(body, true);
    return prisma.$transaction(async tx => {
        const where = { id: jobId, status: "Aktif", ...(publicApplication && { is_public: true }) };
        const job = await tx.jobPosting.findFirst({ where, select: { id: true } });
        if (!job) reject(404, "Lowongan ini sedang tidak menerima lamaran.");
        const duplicate = await tx.applicant.findFirst({
            where: { job_posting_id: jobId, OR: [
                { nomor_telepon: contact.nomor_telepon },
                ...(contact.email ? [{ email: contact.email }] : [])
            ] },
            select: { id: true }
        });
        if (duplicate) reject(409, "Lamaran dengan kontak ini sudah tercatat untuk lowongan tersebut.");
        const kode_kandidat = await generateCandidateCode(tx);
        return tx.applicant.create({ data: {
            ...contact, kode_kandidat, job_posting_id: jobId, status: "Baru Masuk",
            sumber_lamaran: publicApplication ? "Website" : normalizeApplicantSource(body.sumber_lamaran)
        }, include: APPLICANT_RELATIONS });
    }, { isolationLevel: "Serializable" });
}

const createApplicant = action(async (req, res) => {
    const data = await recordApplicant(idOf(req.body?.job_posting_id), req.body, false);
    res.status(201).json({ success: true, message: "Lamaran berhasil dicatat.", data });
}, "Gagal mendaftarkan pelamar.");

const getPublicJob = action(async (req, res) => {
    const data = await prisma.jobPosting.findFirst({
        where: { id: idOf(req.params.id), status: "Aktif", is_public: true }, select: PUBLIC_JOB_FIELDS
    });
    if (!data) reject(404, "Lowongan ini sedang tidak menerima lamaran.");
    res.set("Cache-Control", "no-store").json({ success: true, data });
}, "Gagal membuka lowongan.");

const applyToPublicJob = action(async (req, res) => {
    const body = req.body || {};
    let created = null;
    if (!body.website) created = await recordApplicant(idOf(req.params.id), body, true);
    res.status(201).json({
        success: true,
        message: "Lamaran Anda sudah diterima.",
        kode_kandidat: created?.kode_kandidat || null
    });
}, "Gagal mengirim lamaran. Coba lagi.");

// Webhook Google Forms / Apps Script (dilindungi secret header x-recruitment-webhook-secret)
const ingestGoogleFormWebhook = action(async (req, res) => {
    const expected = String(process.env.RECRUITMENT_WEBHOOK_SECRET || "").trim();
    if (!expected) {
        return res.status(503).json({ success: false, message: "Webhook rekrutmen belum diaktifkan (RECRUITMENT_WEBHOOK_SECRET belum diatur)." });
    }
    const provided = String(req.headers["x-recruitment-webhook-secret"] || "").trim();
    const expectedBuf = Buffer.from(expected);
    const providedBuf = Buffer.from(provided);
    if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
        return res.status(401).json({ success: false, message: "Webhook secret tidak valid." });
    }

    const body = req.body || {};
    let jobId = body.job_posting_id ? idOf(body.job_posting_id) : null;
    if (!jobId) {
        const kodePosisi = text(body.kode_posisi, "Kode posisi", 30)?.toUpperCase() || "TECH";
        const job = await prisma.jobPosting.findFirst({
            where: { status: "Aktif", OR: [{ kode_posisi: kodePosisi }, { departemen: "Teknisi" }] },
            orderBy: { id: "desc" },
            select: { id: true }
        });
        if (!job) reject(404, "Tidak ada lowongan aktif untuk menerima lamaran webhook.");
        jobId = job.id;
    }

    const data = await recordApplicant(jobId, { ...body, sumber_lamaran: body.sumber_lamaran || "Google Form" }, false);
    res.status(201).json({ success: true, message: "Lamaran dari Google Form berhasil masuk ke ERP.", data });
}, "Gagal memproses webhook rekrutmen.");

async function saveApplicant(id, body, changes) {
    if (body.sumber_lamaran !== undefined) changes.sumber_lamaran = normalizeApplicantSource(body.sumber_lamaran);
    if (body.status !== undefined) changes.status = choice(body.status, APPLICANT_STATES, "Status pelamar");
    const guard = changes.status && changes.status !== "Diterima" ? { user_id_hired: null } : {};
    if (Object.keys(guard).length) {
        const updated = await prisma.applicant.updateMany({ where: { id, ...guard }, data: changes });
        if (!updated.count) {
            if (!await prisma.applicant.findUnique({ where: { id }, select: { id: true } })) reject(404, "Pelamar tidak ditemukan.");
            reject(409, "Status pelamar yang sudah memiliki akun staf tidak dapat dipindahkan.");
        }
        return prisma.applicant.findUnique({ where: { id }, include: APPLICANT_RELATIONS });
    }
    return prisma.applicant.update({ where: { id }, data: changes, include: APPLICANT_RELATIONS });
}

const updateApplicant = action(async (req, res) => {
    const body = req.body || {};
    const data = await saveApplicant(idOf(req.params.id), body, getContactChanges(body, false));
    res.json({ success: true, message: "Data pelamar berhasil diperbarui.", data });
}, "Gagal memperbarui pelamar.");

const evaluateApplicant = action(async (req, res) => {
    const id = idOf(req.params.id);
    const current = await prisma.applicant.findUnique({ where: { id } });
    if (!current) reject(404, "Pelamar tidak ditemukan.");

    const body = req.body || {};
    const changes = {};
    for (const field of SCORE_FIELDS) if (body[field] !== undefined) changes[field] = number(body[field], "Skor evaluasi", 100);
    if (body.status_referensi !== undefined) changes.status_referensi = choice(body.status_referensi, REFERENCE_STATUSES, "Status cek referensi");
    if (body.catatan_referensi !== undefined) changes.catatan_referensi = text(body.catatan_referensi, "Catatan referensi", 5000);
    if (body.status_uji_coba !== undefined) changes.status_uji_coba = choice(body.status_uji_coba, TRIAL_STATUSES, "Status uji coba");
    if (body.catatan_uji_coba !== undefined) changes.catatan_uji_coba = text(body.catatan_uji_coba, "Catatan uji coba", 5000);
    if (body.catatan_evaluasi !== undefined) changes.catatan_evaluasi = text(body.catatan_evaluasi, "Catatan evaluasi", 15000);
    if (body.interview_location !== undefined) changes.interview_location = text(body.interview_location, "Lokasi wawancara", 191);
    if (body.interview_at !== undefined) {
        const input = body.interview_at;
        const date = input && typeof input === "string" ? new Date(input) : null;
        if (input && (!date || !Number.isFinite(date.getTime()))) reject(400, "Jadwal wawancara tidak valid.");
        changes.interview_at = date;
    }
    if (body.dokumen_onboarding !== undefined) {
        changes.dokumen_onboarding = sanitizeOnboardingDocs(body.dokumen_onboarding);
    }

    // Auto-compute KomputerAwet weighted score & recommendation server-side
    const mergedForEval = { ...current, ...changes };
    const scored = evaluateRecruitmentScore(mergedForEval);
    changes.nilai_akhir = scored.nilai_akhir;
    changes.rekomendasi = scored.rekomendasi;

    const data = await saveApplicant(id, body, changes);
    res.json({ success: true, message: "Penilaian kandidat berhasil disimpan.", data, evaluation: scored });
}, "Gagal menyimpan penilaian kandidat.");

const hireApplicant = action(async (req, res) => {
    const id = idOf(req.params.id);
    const { role_id, username, email, password } = req.body || {};
    const roleId = idOf(role_id);
    const cleanUsername = text(username, "Username staf", 50, true).toLowerCase();
    const cleanEmail = normalizeEmail(text(email, "Email staf", 150, true));
    if (!/^[a-z0-9._-]{3,50}$/.test(cleanUsername) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        reject(400, "Username atau email staf tidak valid.");
    }
    if (typeof password !== "string" || password.trim().length < 12 || Buffer.byteLength(password, "utf8") > 72
        || ["ServioStaff2026!", "password123"].includes(password)) {
        reject(400, "Gunakan kata sandi unik minimal 12 karakter dan maksimal 72 byte.");
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const data = await prisma.$transaction(async tx => {
        const applicant = await tx.applicant.findUnique({ where: { id } });
        if (!applicant) reject(404, "Pelamar tidak ditemukan.");
        if (applicant.status !== "Diterima" || applicant.user_id_hired) reject(409, "Pelamar harus diterima dan belum memiliki akun staf.");
        const role = await tx.role.findUnique({ where: { id: roleId }, select: { id: true, slug: true } });
        if (!role) reject(400, "Pilih peran staf yang valid.");
        const staff_user = await tx.user.create({
            data: {
                nama: applicant.nama_lengkap, username: cleanUsername, email: cleanEmail, password: hashedPassword,
                role: role.slug, user_roles: { create: { role_id: role.id } }
            }, select: ACCOUNT_FIELDS
        });
        const linked = await tx.applicant.updateMany({
            where: { id, status: "Diterima", user_id_hired: null }, data: { user_id_hired: staff_user.id }
        });
        if (!linked.count) reject(409, "Status pelamar berubah atau akun staf sudah dibuat.");
        return { staff_user, applicant: await tx.applicant.findUnique({ where: { id }, include: APPLICANT_RELATIONS }) };
    });
    res.status(201).json({ success: true, message: "Akun staf dan perannya berhasil dibuat.", data });
}, "Gagal membuat akun staf.");

const deleteApplicant = action(async (req, res) => {
    const id = idOf(req.params.id);
    const deleted = await prisma.applicant.deleteMany({ where: { id, user_id_hired: null } });
    if (!deleted.count) {
        if (!await prisma.applicant.findUnique({ where: { id }, select: { id: true } })) reject(404, "Pelamar tidak ditemukan.");
        reject(409, "Riwayat pelamar yang sudah memiliki akun staf harus disimpan.");
    }
    res.json({ success: true, message: "Data pelamar berhasil dihapus." });
}, "Gagal menghapus pelamar.");

module.exports = {
    getOverviewStats, getJobPostings, getJobById, createJobPosting, updateJobPosting, deleteJobPosting,
    getApplicants, getApplicantById, createApplicant, updateApplicant, evaluateApplicant, hireApplicant, deleteApplicant,
    getPublicJob, applyToPublicJob, ingestGoogleFormWebhook
};
