const { execSync } = require("child_process");
const { PrismaClient } = require("@prisma/client");

async function main() {
    console.log("🚀 [INIT] Memulai inisialisasi database backend Serv.io...");
    const prisma = new PrismaClient();

    // 1. Tunggu database siap
    let connected = false;
    for (let i = 1; i <= 30; i++) {
        try {
            await prisma.$queryRaw`SELECT 1`;
            connected = true;
            console.log(`✅ [INIT] Database terhubung (percobaan ${i}).`);
            break;
        } catch (e) {
            console.log(`⏳ [INIT] Menunggu MySQL siap (${i}/30)...`);
            await new Promise((r) => setTimeout(r, 2000));
        }
    }

    if (!connected) {
        console.error("❌ [INIT] Gagal terhubung ke database setelah 30 percobaan.");
        process.exit(1);
    }

    // Staging predates Prisma migration history. Apply the schema without
    // permitting destructive changes; stop startup if it cannot be applied.
    console.log("📦 [INIT] Sinkronisasi skema database (tanpa kehilangan data)...");
    execSync("npx prisma db push --skip-generate", { stdio: "inherit" });
    console.log("✅ [INIT] Skema database berhasil disinkronkan.");

    // 2b. Verifikasi & pastikan kolom custom_badges & is_revisi_acc tersedia
    try {
        for (const tbl of ["Customer", "customer"]) {
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS custom_badges JSON NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN custom_badges JSON NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_active TINYINT(1) NOT NULL DEFAULT 1;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS deleted_at DATETIME NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN deleted_at DATETIME NULL;`).catch(() => {});
            });
        }
        for (const tbl of ["TiketServis", "tiket_servis", "tiketservis"]) {
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_revisi_acc TINYINT(1) DEFAULT 0;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN is_revisi_acc TINYINT(1) DEFAULT 0;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS jml_revisi_acc INT DEFAULT 0;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN jml_revisi_acc INT DEFAULT 0;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS alasan_revisi_acc TEXT NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN alasan_revisi_acc TEXT NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS tgl_revisi_acc DATETIME NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN tgl_revisi_acc DATETIME NULL;`).catch(() => {});
            });
        }
        for (const tbl of ["Applicant", "applicant"]) {
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS sumber_lamaran VARCHAR(100) DEFAULT 'Walk-in';`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN sumber_lamaran VARCHAR(100) DEFAULT 'Walk-in';`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS interview_at DATETIME NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN interview_at DATETIME NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS interview_location VARCHAR(191) NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN interview_location VARCHAR(191) NULL;`).catch(() => {});
            });
        }
        for (const tbl of ["JobPosting", "job_posting", "jobposting"]) {
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_public TINYINT(1) NOT NULL DEFAULT 0;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN is_public TINYINT(1) NOT NULL DEFAULT 0;`).catch(() => {});
            });
        }
        for (const tbl of ["User", "user"]) {
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS foto_profile VARCHAR(255) NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN foto_profile VARCHAR(255) NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_active TINYINT(1) NOT NULL DEFAULT 1;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS deactivated_at DATETIME NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN deactivated_at DATETIME NULL;`).catch(() => {});
            });
        }
        for (const tbl of ["AttendanceRecord", "attendance_record", "attendancerecord"]) {
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_tugas_luar TINYINT(1) DEFAULT 0;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN is_tugas_luar TINYINT(1) DEFAULT 0;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS alasan_tugas_luar TEXT NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN alasan_tugas_luar TEXT NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS status_review VARCHAR(50) DEFAULT 'valid';`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN status_review VARCHAR(50) DEFAULT 'valid';`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS reviewed_by_id INT NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN reviewed_by_id INT NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS reviewed_at DATETIME NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN reviewed_at DATETIME NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS catatan_review TEXT NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN catatan_review TEXT NULL;`).catch(() => {});
            });
        }
        for (const tbl of ["AttendancePolicy", "attendance_policy", "attendancepolicy"]) {
            // Update default workshop location to Pekayon coordinates (-6.26064, 106.98744) with 500m geofence
            await prisma.$executeRawUnsafe(`UPDATE ${tbl} SET nama_kantor = 'Workshop Utama Pekayon', latitude = -6.26064, longitude = 106.98744, radius_meter = 500, is_geofence_active = 1 WHERE latitude BETWEEN -6.2800 AND -6.2080 OR nama_kantor = 'Workshop Utama' OR nama_kantor = 'Workshop Utama Pekayon';`).catch(() => {});
        }
        for (const tbl of ["RepairWiki", "repair_wiki", "repairwiki"]) {
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_public TINYINT(1) NOT NULL DEFAULT 0;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN is_public TINYINT(1) NOT NULL DEFAULT 0;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS public_slug VARCHAR(180) NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN public_slug VARCHAR(180) NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS public_summary VARCHAR(320) NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN public_summary VARCHAR(320) NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS target_persona VARCHAR(100) NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN target_persona VARCHAR(100) NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS published_at DATETIME NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN published_at DATETIME NULL;`).catch(() => {});
            });
        }
        for (const tbl of ["ChatMessage", "chat_message", "chatmessage"]) {
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS edited_at DATETIME NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN edited_at DATETIME NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS is_forwarded TINYINT(1) NOT NULL DEFAULT 0;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN is_forwarded TINYINT(1) NOT NULL DEFAULT 0;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS forwarded_from_id INT NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN forwarded_from_id INT NULL;`).catch(() => {});
            });
        }
        for (const tbl of ["Sparepart", "sparepart"]) {
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS sub_kategori VARCHAR(80) NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN sub_kategori VARCHAR(80) NULL;`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS lokasi_rak VARCHAR(80) NULL DEFAULT 'PUSAT';`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN lokasi_rak VARCHAR(80) NULL DEFAULT 'PUSAT';`).catch(() => {});
            });
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS tahun_masuk_terakhir INT NULL;`).catch(async () => {
                await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN tahun_masuk_terakhir INT NULL;`).catch(() => {});
            });
        }
    } catch (e) {
        // Kolom sudah ada atau variasi casing diabaikan
    }

    // 3. Cek apakah database kosong
    try {
        const userCount = await prisma.user.count();
        if (userCount === 0) {
            console.log("🌱 [INIT] Database masih kosong (0 user). Menjalankan inisialisasi awal (seed)...");
            execSync("node seed.js", { stdio: "inherit" });
            console.log("✅ [INIT] Seeding inisial selesai.");
        } else {
            console.log(`✅ [INIT] Data aman (${userCount} staf/pengguna ditemukan). Seeding dilewati.`);
        }

        // 3b. Hapus akun fiktif H. Bambang (Owner Utama) dari database jika masih ada
        try {
            const fictionalOwners = await prisma.user.findMany({
                where: {
                    OR: [
                        { username: "owner" },
                        { email: "owner@workshop.com" },
                        { nama: { contains: "Bambang Yangversa" } }
                    ]
                }
            });
            for (const fo of fictionalOwners) {
                console.log(`🧹 [INIT] Menghapus akun fiktif '${fo.nama}' (ID: ${fo.id}, ${fo.email})...`);
                await prisma.activityLog.deleteMany({ where: { user_id: fo.id } }).catch(() => {});
                await prisma.notification.deleteMany({ where: { OR: [{ recipient_id: fo.id }, { sender_id: fo.id }] } }).catch(() => {});
                await prisma.attendanceRecord.deleteMany({ where: { user_id: fo.id } }).catch(() => {});
                await prisma.leaveRequest.deleteMany({ where: { user_id: fo.id } }).catch(() => {});
                await prisma.user.delete({ where: { id: fo.id } }).catch(() => {});
                console.log(`✅ [INIT] Akun owner fiktif '${fo.nama}' berhasil dibersihkan dari database.`);
            }
        } catch (cleanErr) {
            console.warn("⚠️ [INIT] Pembersihan akun fiktif dilewati:", cleanErr.message);
        }

        // 4. Pastikan akun Owner (Arni & Vivero) selalu ada dan sinkron di environment staging
        const isStaging = process.env.APP_ENV === "staging" || 
                          process.env.DATABASE_URL?.includes("yvs_staging") || 
                          process.env.STAGING_OWNER_ARNI_PASSWORD || 
                          process.env.STAGING_OWNER_VIVERO_PASSWORD;
        if (isStaging) {
            console.log("👑 [INIT] Menjalankan sinkronisasi akun Owner staging...");
            try {
                execSync("node scripts/staging-owner-users.js", { stdio: "inherit" });
            } catch (ownerErr) {
                console.warn("⚠️ [INIT] Peringatan: Sinkronisasi akun Owner staging dilewati:", ownerErr.message);
            }
        }

        // Seed capabilities after owner bootstrap. The seed preserves edited
        // role grants and existing Super Admin designations on later deploys.
        if (isStaging) {
            console.log("🔐 [INIT] Menyelaraskan katalog permission dan role staging...");
            execSync("node scripts/seed-rbac.js", {
                stdio: "inherit",
                env: { ...process.env, SUPER_ADMIN_EMAIL: process.env.SUPER_ADMIN_EMAIL || "arni@workshop.com" }
            });
        }
    } catch (err) {
        console.error("❌ [INIT] Inisialisasi pengguna dan izin gagal:", err.message);
        throw err;
    } finally {
        await prisma.$disconnect();
    }

    console.log("🎉 [INIT] Inisialisasi database selesai.");
}

main().catch((err) => {
    console.error("❌ [INIT] Terjadi kesalahan fatal:", err);
    process.exit(1);
});

