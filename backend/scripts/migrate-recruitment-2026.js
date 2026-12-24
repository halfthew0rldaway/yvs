#!/usr/bin/env node
/**
 * Idempotent Migration Script: KomputerAwet Documented Recruitment System (2026)
 * Reads KomputerAwet_Sistem_Rekrutmen_Terdokumentasi.xlsx (or pre-extracted JSON via --json=<path>)
 * and safely migrates:
 *  1. JobPosting position config from 01_PENGATURAN_POSISI (kode_posisi: TECH)
 *  2. All 32 real candidates from 02_MASTER_KANDIDAT + 04_DATA_LAMARAN (joined by ID_Kandidat)
 *
 * Safe to re-run multiple times (upserts by kode_kandidat and deduplicates by normalized phone).
 *
 * Usage:
 *   node backend/scripts/migrate-recruitment-2026.js [--dry-run] [--xlsx=/path/to/file.xlsx] [--json=/path/to/data.json]
 */

const fs = require("fs");
const path = require("path");
const prisma = require("../src/config/database");
const { normalizePhone, normalizeEmail, normalizeName, normalizeApplicantSource } = require("../src/utils/normalize");
const { evaluateRecruitmentScore } = require("../src/utils/recruitmentScoring");

function excelSerialToDate(serial) {
    const n = Number(serial);
    if (!Number.isFinite(n) || n < 20000) return null;
    // Excel epoch: 1899-12-30 UTC (WIB offset -7h because Google Sheets timestamps are local WIB)
    const utcMs = Math.round((n - 25569) * 86400 * 1000) - 7 * 3600 * 1000;
    const d = new Date(utcMs);
    return Number.isFinite(d.getTime()) ? d : null;
}

function cleanStr(val, max = 1000) {
    if (val === null || val === undefined) return null;
    const s = String(val).trim();
    if (!s || s === "-" || s.toLowerCase() === "tidak ada") return null;
    return s.length > max ? s.slice(0, max) : s;
}

function cleanUrl(val) {
    const s = cleanStr(val, 255);
    if (!s) return null;
    // Extract first http(s) URL if multiple links or surrounding text exist
    const match = s.match(/https?:\/\/[^\s,;]+/i);
    if (!match) return null;
    try {
        const u = new URL(match[0]);
        if (["http:", "https:"].includes(u.protocol)) return u.toString().slice(0, 255);
    } catch {}
    return null;
}

function estimateExperienceYears(text, isFreshGrad) {
    if (!text) return 0;
    const lower = String(text).toLowerCase();
    const yearMatches = [...lower.matchAll(/(\d+)\s*(tahun|thn|yr)/g)].map((m) => Number(m[1]));
    if (yearMatches.length > 0) {
        return Math.min(30, Math.max(...yearMatches));
    }
    if (lower.includes("pkl") || lower.includes("magang") || isFreshGrad) return 0;
    return 1;
}

function mapStageToStatus(rawStage) {
    const s = String(rawStage || "").trim().toLowerCase();
    if (!s || s === "melamar") return "Baru Masuk";
    if (s.includes("penyaringan") || s.includes("screening")) return "Screening";
    if (s.includes("logika") || s.includes("teknis")) return "Tes Logika & Teknis";
    if (s.includes("wawancara") || s.includes("praktik") || s.includes("uji_coba") || s.includes("referensi") || s.includes("evaluasi") || s.includes("penawaran")) {
        return "Wawancara / Trial";
    }
    if (s.includes("diterima")) return "Diterima";
    if (s.includes("ditolak")) return "Ditolak";
    if (s.includes("mundur")) return "Mengundurkan Diri";
    return "Baru Masuk";
}

function loadWorkbookPayload(args) {
    const jsonArg = args.find((a) => a.startsWith("--json="));
    if (jsonArg) {
        const filePath = jsonArg.slice("--json=".length);
        return JSON.parse(fs.readFileSync(filePath, "utf8"));
    }

    const xlsxArg = args.find((a) => a.startsWith("--xlsx="));
    const xlsxPath = xlsxArg
        ? xlsxArg.slice("--xlsx=".length)
        : path.resolve(__dirname, "../../bahanbahan/KomputerAwet_Sistem_Rekrutmen_Terdokumentasi.xlsx");

    let XLSX;
    try {
        XLSX = require("xlsx");
    } catch {
        XLSX = require(path.resolve(__dirname, "../../frontend/node_modules/xlsx"));
    }

    const wb = XLSX.readFile(xlsxPath);
    const toRows = (sheetName) => {
        const ws = wb.Sheets[sheetName];
        if (!ws) return [];
        return XLSX.utils.sheet_to_json(ws, { defval: "" });
    };

    return {
        positions: toRows("01_PENGATURAN_POSISI"),
        masters: toRows("02_MASTER_KANDIDAT"),
        applications: toRows("04_DATA_LAMARAN"),
    };
}

async function main() {
    const args = process.argv.slice(2);
    const dryRun = args.includes("--dry-run");
    const exportJsonArg = args.find((a) => a.startsWith("--export-json="));

    const payload = loadWorkbookPayload(args);

    if (exportJsonArg) {
        const outPath = exportJsonArg.slice("--export-json=".length);
        fs.writeFileSync(outPath, JSON.stringify(payload));
        console.log(`Exported workbook payload to ${outPath} (${payload.masters.length} master rows, ${payload.applications.length} application rows)`);
        return;
    }

    // Index 04_DATA_LAMARAN by ID_Kandidat
    const appByCode = new Map();
    for (const row of payload.applications || []) {
        const code = cleanStr(row.ID_Kandidat, 40);
        if (code) appByCode.set(code, row);
    }

    // 1. Upsert JobPosting for TECH (Teknisi — KomputerAwet)
    const posRow = (payload.positions || []).find((r) => cleanStr(r.Kode_Posisi || r["Kode Posisi"], 30)) || {};
    const kodePosisi = (cleanStr(posRow["Kode Posisi"], 30) || "TECH").toUpperCase();
    const judulPosisi = "Teknisi Komputer & Laptop (KomputerAwet)";
    const jumlahKebutuhan = 2; // Matches 00_DASHBOARD target

    let job = dryRun
        ? null
        : await prisma.jobPosting.findFirst({
              where: { OR: [{ kode_posisi: kodePosisi }, { judul_posisi: judulPosisi }] },
          });

    const jobData = {
        kode_posisi: kodePosisi,
        judul_posisi: judulPosisi,
        departemen: "Teknisi",
        tipe_kerja: "Full Time",
        lokasi: "Workshop Utama Pekayon (KomputerAwet)",
        status: "Aktif",
        is_public: true,
        jumlah_kebutuhan: jumlahKebutuhan,
        prioritas: cleanStr(posRow["Prioritas"], 30) || "Tinggi",
        atasan_langsung: cleanStr(posRow["Atasan Langsung"], 100) || "Pemilik",
        deskripsi:
            "• Prioritas layanan pelanggan workshop (diagnosa, instalasi OS, bongkar-pasang, dan perawatan unit laptop/PC).\n" +
            "• Saat senggang memeriksa, menguji, dan memproses unit komputer hasil lelang sesuai SOP KomputerAwet.\n" +
            "• Wajib menjalankan standar 8-Point Quality Control (QC), dokumentasi pengerjaan, dan perlindungan aset pelanggan.",
        kualifikasi:
            "• Pendidikan minimal SMK TKJ / Elektronika / D3 / S1 atau berpengalaman servis komputer/laptop.\n" +
            "• Memenuhi ambang rubrik KomputerAwet: Logika >= 60, Teknis >= 60, Praktik >= 70, Nilai Akhir >= 70.\n" +
            "• Lulus gerbang wajib Cek Referensi dan Uji Coba Kerja di workshop.",
    };

    if (!dryRun) {
        if (job) {
            job = await prisma.jobPosting.update({ where: { id: job.id }, data: jobData });
        } else {
            job = await prisma.jobPosting.create({ data: jobData });
        }
    }

    console.log(`[JobPosting] ${dryRun ? "(DRY-RUN) " : ""}${kodePosisi} -> ${judulPosisi} (id=${job?.id || "new"})`);

    // 2. Migrate candidates
    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (const m of payload.masters || []) {
        const code = cleanStr(m.ID_Kandidat, 40);
        const rawName = cleanStr(m.Nama_Lengkap, 150);
        if (!code || !rawName) continue;

        const app = appByCode.get(code) || {};
        const nama_lengkap = normalizeName(rawName);
        const rawPhone = cleanStr(m.Nomor_Telepon || app.Nomor_Telepon, 50) || "";
        const nomor_telepon = normalizePhone(rawPhone) || rawPhone.replace(/\D/g, "").slice(0, 20) || "0800000000";
        const email = normalizeEmail(cleanStr(m.Email || app.Email, 150) || "") || null;
        const pendidikan = cleanStr(m.Pendidikan || app.Jenjang_Pendidikan, 100);
        const nama_sekolah = cleanStr(app.Nama_Sekolah || (String(m.Catatan_Internal || "").replace(/^Nama sekolah:\s*/i, "")), 150);
        const jurusan = cleanStr(m.Jurusan || app.Jurusan, 150);
        const tahunLulusRaw = parseInt(String(app.Tahun_Lulus || "").replace(/\D/g, ""), 10);
        const tahun_lulus = Number.isFinite(tahunLulusRaw) && tahunLulusRaw >= 1980 && tahunLulusRaw <= 2035 ? tahunLulusRaw : null;
        const lulusan_baru = String(m.Lulusan_Baru || "").trim().toUpperCase() === "YA";
        const pengalamanText = cleanStr(app.Pengalaman_Kerja || m.Pengalaman_Kerja, 3000);
        const pengalaman_thn = estimateExperienceYears(pengalamanText, lulusan_baru);
        const alamat = cleanStr(app.Alamat, 255);
        const driveUrl = cleanUrl(app.Tautan_Portofolio || m.Tautan_Folder_Kandidat);
        const sumber_lamaran = normalizeApplicantSource(cleanStr(m.Sumber_Lamaran || app.Sumber_Lamaran, 100) || "Google Form");
        const status = mapStageToStatus(m.Tahap_Saat_Ini);
        const created_at = excelSerialToDate(m.Tanggal_Lamaran || app.Waktu_Masuk) || new Date();

        const skor_penyaringan = Number(m.Nilai_Penyaringan) || 0;
        const skor_logika = Number(m.Nilai_Logika) || 0;
        const skor_teknis = Number(m.Nilai_Teknis) || 0;
        const skor_wawancara = Number(m.Nilai_Wawancara) || 0;
        const skor_praktik = Number(m.Nilai_Praktik) || 0;
        const nilai_uji_coba = Number(m.Nilai_Uji_Coba) || 0;
        const status_referensi = cleanStr(m.Status_Referensi, 30) || "Menunggu";
        const status_uji_coba = nilai_uji_coba >= 70 ? "Lulus" : "Menunggu";

        const scored = evaluateRecruitmentScore({
            skor_penyaringan,
            skor_wawancara,
            skor_logika,
            skor_teknis,
            skor_praktik,
            status_referensi,
            status_uji_coba,
        });

        const profil_detail = {
            nama_panggilan: cleanStr(app.Nama_Panggilan, 80),
            jenis_kelamin: cleanStr(app.Jenis_Kelamin, 40),
            kota: cleanStr(app.Kota, 100),
            provinsi: cleanStr(app.Provinsi, 100),
            status_pernikahan: cleanStr(app.Status_Pernikahan, 50),
            pengalaman_kerja_detail: pengalamanText,
            keahlian_teknis: cleanStr(app.Keahlian_Teknis, 3000),
            keahlian_komputer: cleanStr(app.Keahlian_Komputer, 1000),
            kemampuan_bahasa: cleanStr(app.Kemampuan_Bahasa, 500),
            sertifikasi: cleanStr(app.Sertifikasi, 1000),
            motivasi: cleanStr(app.Informasi_Tambahan, 3000),
            hobi_minat: cleanStr(app.Hobi_dan_Minat, 1000),
            tujuan_cita_cita: cleanStr(app.Tujuan_dan_Cita_Cita, 2000),
            kepribadian_cara_kerja: cleanStr(app.Kepribadian_dan_Cara_Kerja, 2000),
            pengalaman_organisasi: cleanStr(app.Pengalaman_Organisasi_dan_Sosial, 1000),
            keterampilan_nonteknis: cleanStr(app.Keterampilan_Nonteknis, 1000),
        };

        const data = {
            kode_kandidat: code,
            job_posting_id: job ? job.id : 1,
            nama_lengkap,
            email,
            nomor_telepon,
            alamat,
            pendidikan,
            nama_sekolah,
            jurusan,
            tahun_lulus,
            lulusan_baru,
            pengalaman_thn,
            resume_url: driveUrl,
            portofolio_url: null,
            profil_detail,
            sumber_lamaran,
            status,
            skor_penyaringan,
            skor_wawancara,
            skor_logika,
            skor_teknis,
            skor_praktik,
            skor_attitude: skor_wawancara,
            skor_sop: skor_penyaringan,
            status_referensi,
            status_uji_coba,
            nilai_uji_coba,
            nilai_akhir: scored.nilai_akhir,
            rekomendasi: scored.rekomendasi,
            catatan_evaluasi: cleanStr(m.Catatan_Internal, 2000),
            created_at,
        };

        if (dryRun) {
            created++;
            continue;
        }

        const existing = await prisma.applicant.findFirst({
            where: {
                OR: [
                    { kode_kandidat: code },
                    { job_posting_id: job.id, nomor_telepon },
                ],
            },
            select: { id: true, status: true, nilai_akhir: true },
        });

        if (existing) {
            // Preserve HR progress if candidate has already been evaluated/moved in ERP
            const updatePayload = { ...data };
            if (existing.status !== "Baru Masuk") delete updatePayload.status;
            if (Number(existing.nilai_akhir || 0) > 0) {
                delete updatePayload.skor_penyaringan;
                delete updatePayload.skor_wawancara;
                delete updatePayload.skor_logika;
                delete updatePayload.skor_teknis;
                delete updatePayload.skor_praktik;
                delete updatePayload.nilai_akhir;
                delete updatePayload.rekomendasi;
            }
            delete updatePayload.created_at;
            await prisma.applicant.update({ where: { id: existing.id }, data: updatePayload });
            updated++;
        } else {
            await prisma.applicant.create({ data });
            created++;
        }
    }

    console.log(`[Applicants] ${dryRun ? "(DRY-RUN) " : ""}created=${created}, updated=${updated}, skipped=${skipped}`);
}

main()
    .catch((err) => {
        console.error("Migration error:", err);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
