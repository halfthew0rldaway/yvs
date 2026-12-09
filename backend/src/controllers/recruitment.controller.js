const prisma = require("../config/database");
const bcrypt = require("bcrypt");
const { normalizePhone, normalizeEmail, normalizeName, normalizeApplicantSource } = require("../utils/normalize");
const { parsePagination, buildPaginationResponse } = require("../utils/pagination");

const JOB_STATES = ["Draft", "Aktif", "Ditutup"];
const APPLICANT_STATES = ["Baru Masuk", "Screening", "Tes Logika & Teknis", "Wawancara / Trial", "Diterima", "Ditolak"];
const SCORE_FIELDS = ["skor_logika", "skor_teknis", "skor_attitude", "skor_sop"];
const PUBLIC_JOB_FIELDS = {
    id: true, judul_posisi: true, departemen: true, tipe_kerja: true, lokasi: true,
    deskripsi: true, kualifikasi: true, gaji_min: true, gaji_max: true
};
const ACCOUNT_FIELDS = { id: true, nama: true, username: true, email: true, role: true };
const APPLICANT_RELATIONS = {
    job_posting: { select: { id: true, judul_posisi: true, departemen: true } },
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
        ["judul_posisi", "Judul posisi", 150, true], ["departemen", "Departemen", 100, true],
        ["tipe_kerja", "Tipe kerja", 100, true], ["lokasi", "Lokasi", 191, true],
        ["nomor_kontak", "Nomor kontak", 50], ["deskripsi", "Deskripsi", 20000],
        ["kualifikasi", "Kualifikasi", 20000], ["iklan_template", "Teks iklan", 20000]
    ]) {
        if (body[field] !== undefined || (!current && ["judul_posisi", "departemen"].includes(field))) {
            changes[field] = text(body[field], label, max, required);
        }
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
    if (body.pengalaman_thn !== undefined) changes.pengalaman_thn = number(body.pengalaman_thn, "Pengalaman kerja", 70);
    if (body.resume_url !== undefined) changes.resume_url = link(body.resume_url, "Tautan CV");
    if (body.portofolio_url !== undefined) changes.portofolio_url = link(body.portofolio_url, "Tautan portofolio");
    return changes;
}

const getOverviewStats = action(async (req, res) => {
    const now = new Date();
    const [groups, sources, activeJobs, onboarded, overdueInterviews, interviews] = await Promise.all([
        prisma.applicant.groupBy({ by: ["status"], _count: { id: true } }),
        prisma.applicant.groupBy({ by: ["sumber_lamaran"], _count: { id: true } }),
        prisma.jobPosting.count({ where: { status: "Aktif" } }),
        prisma.applicant.count({ where: { user_id_hired: { not: null } } }),
        prisma.applicant.count({ where: { status: "Wawancara / Trial", interview_at: { lt: now } } }),
        prisma.applicant.findMany({
            where: { status: "Wawancara / Trial", interview_at: { gte: now } },
            select: { id: true, nama_lengkap: true, interview_at: true, interview_location: true, job_posting: { select: { judul_posisi: true } } },
            orderBy: [{ interview_at: "asc" }, { id: "asc" }], take: 12
        })
    ]);
    const byStatus = Object.fromEntries(groups.map(group => [group.status, group._count.id]));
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
        diterima: byStatus.Diterima || 0, ditolak: byStatus.Ditolak || 0,
        onboarded, lowongan_aktif: activeJobs,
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
    const { job_id, status, search, sumber } = req.query;
    const where = {};
    if (job_id && job_id !== "all") where.job_posting_id = idOf(job_id);
    if (status && status !== "all") where.status = choice(status, APPLICANT_STATES, "Status pelamar");
    if (sumber && sumber !== "all") where.sumber_lamaran = text(sumber, "Sumber lamaran", 100, true);
    const query = text(search, "Pencarian", 150);
    if (query) {
        where.OR = ["nama_lengkap", "nomor_telepon", "email", "pendidikan", "sumber_lamaran"].map(field => ({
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
        return tx.applicant.create({ data: {
            ...contact, job_posting_id: jobId, status: "Baru Masuk",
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
    if (!body.website) await recordApplicant(idOf(req.params.id), body, true);
    res.status(201).json({ success: true, message: "Lamaran Anda sudah diterima." });
}, "Gagal mengirim lamaran. Coba lagi.");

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
    const body = req.body || {};
    const changes = {};
    for (const field of SCORE_FIELDS) if (body[field] !== undefined) changes[field] = number(body[field], "Skor evaluasi", 100);
    if (body.catatan_evaluasi !== undefined) changes.catatan_evaluasi = text(body.catatan_evaluasi, "Catatan evaluasi", 15000);
    if (body.interview_location !== undefined) changes.interview_location = text(body.interview_location, "Lokasi wawancara", 191);
    if (body.interview_at !== undefined) {
        const input = body.interview_at;
        const date = input && typeof input === "string" ? new Date(input) : null;
        if (input && (!date || !Number.isFinite(date.getTime()))) reject(400, "Jadwal wawancara tidak valid.");
        changes.interview_at = date;
    }
    const data = await saveApplicant(idOf(req.params.id), body, changes);
    res.json({ success: true, message: "Penilaian kandidat berhasil disimpan.", data });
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
    getPublicJob, applyToPublicJob
};
