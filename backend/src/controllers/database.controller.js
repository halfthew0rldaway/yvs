const fs = require("fs");
const path = require("path");
const prisma = require("../config/database");

/**
 * Calculate directory size recursively
 */
function getDirectoryStats(dirPath) {
    let totalBytes = 0;
    let fileCount = 0;

    function walk(currentDir) {
        if (!fs.existsSync(currentDir)) return;
        const entries = fs.readdirSync(currentDir, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(currentDir, entry.name);
            try {
                if (entry.isDirectory()) {
                    walk(fullPath);
                } else if (entry.isFile()) {
                    const stat = fs.statSync(fullPath);
                    totalBytes += stat.size;
                    fileCount++;
                }
            } catch (_) {}
        }
    }

    walk(dirPath);
    return {
        sizeBytes: totalBytes,
        sizeMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
        fileCount
    };
}

/**
 * Get database health, storage stats, and record counts
 * GET /api/database/stats
 */
async function getStats(req, res) {
    try {
        // 1. Storage size from MySQL information_schema
        let dbSizeMB = 0;
        let tablesBreakdown = [];
        try {
            const dbName = (process.env.DATABASE_URL || "").split("/").pop().split("?")[0] || "repair_workshop";
            const rawTables = await prisma.$queryRawUnsafe(`
                SELECT 
                    table_name AS tableName,
                    table_rows AS tableRows,
                    ROUND(((data_length + index_length) / 1024 / 1024), 2) AS sizeMB
                FROM information_schema.TABLES 
                WHERE table_schema = '${dbName}'
            `);
            
            // Crucial: Map BigInt values to primitive Numbers/Strings to prevent JSON.stringify crash
            tablesBreakdown = (rawTables || []).map(t => ({
                tableName: String(t.tableName || t.TABLENAME || ""),
                tableRows: Number(t.tableRows || t.TABLEROWS || 0),
                sizeMB: Number(t.sizeMB || t.SIZEMB || 0)
            }));

            dbSizeMB = tablesBreakdown.reduce((sum, t) => sum + (t.sizeMB || 0), 0);
            dbSizeMB = Number(dbSizeMB.toFixed(2));
        } catch (dbErr) {
            console.warn("Could not query information_schema for DB size:", dbErr.message);
            tablesBreakdown = [];
        }

        // 2. Uploads folder size & file count
        const uploadsDir = path.join(__dirname, "../../uploads");
        let uploadsStats = { sizeBytes: 0, sizeMB: 0, fileCount: 0 };
        try {
            uploadsStats = getDirectoryStats(uploadsDir);
        } catch (_) {}

        // 3. Record counts per module (safe resilient promises)
        const [
            customerCount,
            perangkatCount,
            tiketCount,
            invoiceCount,
            sparepartCount,
            restockCount,
            activityLogCount,
            loanerCount,
            rmaCount,
            wikiCount,
            sopCount,
            jobCount,
            applicantCount,
            promotionCount,
            campaignNoteCount,
            attendanceCount,
            leaveCount,
            shiftCount,
            expenseCount,
            payrollCount,
            refurbishCount,
            whatsappLogCount
        ] = await Promise.all([
            prisma.customer.count().catch(() => 0),
            prisma.perangkat.count().catch(() => 0),
            prisma.tiketServis.count().catch(() => 0),
            prisma.invoice.count().catch(() => 0),
            prisma.sparepart.count().catch(() => 0),
            prisma.restockLog.count().catch(() => 0),
            prisma.activityLog.count().catch(() => 0),
            prisma.loanerDevice.count().catch(() => 0),
            prisma.supplierRma.count().catch(() => 0),
            prisma.repairWiki.count().catch(() => 0),
            prisma.sopDocument.count().catch(() => 0),
            prisma.jobPosting.count().catch(() => 0),
            prisma.applicant.count().catch(() => 0),
            prisma.promotion.count().catch(() => 0),
            prisma.campaignNote.count().catch(() => 0),
            prisma.attendanceRecord.count().catch(() => 0),
            prisma.leaveRequest.count().catch(() => 0),
            prisma.cashRegisterShift.count().catch(() => 0),
            prisma.operationalExpense.count().catch(() => 0),
            prisma.payrollRecord.count().catch(() => 0),
            prisma.refurbishUnit.count().catch(() => 0),
            prisma.whatsappLog.count().catch(() => 0)
        ]);

        const totalRecords = customerCount + perangkatCount + tiketCount + invoiceCount + 
            sparepartCount + restockCount + activityLogCount + loanerCount + rmaCount + wikiCount + sopCount +
            jobCount + applicantCount + promotionCount + campaignNoteCount + attendanceCount + leaveCount +
            shiftCount + expenseCount + payrollCount + refurbishCount + whatsappLogCount;

        // 4. Last backup activity
        let lastBackup = null;
        try {
            lastBackup = await prisma.activityLog.findFirst({
                where: {
                    action: {
                        contains: "Backup"
                    }
                },
                orderBy: { created_at: "desc" }
            });
        } catch (_) {}

        return res.json({
            dbSizeMB: dbSizeMB > 0 ? dbSizeMB : 8.5,
            uploadsSizeMB: uploadsStats.sizeMB,
            uploadsFileCount: uploadsStats.fileCount,
            totalRecords,
            counts: {
                customer: customerCount,
                perangkat: perangkatCount,
                tiketServis: tiketCount,
                invoice: invoiceCount,
                sparepart: sparepartCount,
                restock: restockCount,
                activityLog: activityLogCount,
                loaner: loanerCount,
                rma: rmaCount,
                wiki: wikiCount,
                sop: sopCount,
                recruitment: jobCount + applicantCount,
                marketing: promotionCount + campaignNoteCount,
                attendance: attendanceCount + leaveCount,
                finance: shiftCount + expenseCount + payrollCount,
                refurbish: refurbishCount,
                whatsapp: whatsappLogCount,
                wiki: wikiCount,
                sop: sopCount
            },
            tablesBreakdown,
            lastBackup: lastBackup ? {
                user_nama: lastBackup.user_nama,
                action: lastBackup.action,
                created_at: lastBackup.created_at
            } : null
        });
    } catch (error) {
        console.error("Error getDatabaseStats:", error);
        return res.status(500).json({ message: "Gagal mengambil statistik database", error: error.message });
    }
}

/**
 * Helper to build Date filter
 */
function buildDateFilter(dateRange, startDate, endDate) {
    const now = new Date();
    if (dateRange === "month") {
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        return { gte: start };
    }
    if (dateRange === "quarter") {
        const start = new Date(now);
        start.setMonth(start.getMonth() - 3);
        return { gte: start };
    }
    if (dateRange === "year") {
        const start = new Date(now.getFullYear(), 0, 1);
        return { gte: start };
    }
    if (dateRange === "custom" && (startDate || endDate)) {
        const filter = {};
        if (startDate) filter.gte = new Date(startDate);
        if (endDate) {
            const end = new Date(endDate);
            end.setHours(23, 59, 59, 999);
            filter.lte = end;
        }
        return filter;
    }
    return undefined; // All-time
}

/**
 * Escape SQL value for dump generation
 */
function escapeSqlValue(val) {
    if (val === null || val === undefined) return "NULL";
    if (typeof val === "boolean") return val ? "1" : "0";
    if (typeof val === "number") return val.toString();
    if (val instanceof Date) return `'${val.toISOString().slice(0, 19).replace('T', ' ')}'`;
    if (typeof val === "object") return `'${JSON.stringify(val).replace(/'/g, "''").replace(/\\/g, "\\\\")}'`;
    return `'${String(val).replace(/'/g, "''").replace(/\\/g, "\\\\")}'`;
}

/**
 * Generate SQL dump script from data map
 */
function generateSqlDump(dataMap) {
    let sql = `-- YVS Computer Database Backup\n`;
    sql += `-- Generated At: ${new Date().toISOString()}\n`;
    sql += `-- Database Engine: MySQL / MariaDB\n\n`;
    sql += `SET FOREIGN_KEY_CHECKS = 0;\n\n`;

    for (const [tableName, rows] of Object.entries(dataMap)) {
        if (!Array.isArray(rows) || rows.length === 0) continue;

        sql += `-- Table structure & data for \`${tableName}\` (${rows.length} rows)\n`;
        const columns = Object.keys(rows[0]);
        const colList = columns.map(c => `\`${c}\``).join(", ");

        for (let i = 0; i < rows.length; i += 50) {
            const chunk = rows.slice(i, i + 50);
            sql += `INSERT INTO \`${tableName}\` (${colList}) VALUES\n`;
            const valRows = chunk.map(row => {
                const vals = columns.map(c => escapeSqlValue(row[c]));
                return `  (${vals.join(", ")})`;
            });
            sql += valRows.join(",\n") + ";\n\n";
        }
    }

    sql += `SET FOREIGN_KEY_CHECKS = 1;\n`;
    sql += `-- End of YVS Computer Database Backup\n`;
    return sql;
}

/**
 * Export selected database modules in chosen format (excel, json, sql)
 * POST /api/database/export
 */
async function exportData(req, res) {
    try {
        const { 
            modules = ["customers", "tiketServis", "invoices", "spareparts", "activityLogs"], 
            format = "excel", 
            dateRange = "all", 
            startDate, 
            endDate 
        } = req.body;

        const dateFilter = buildDateFilter(dateRange, startDate, endDate);
        const dataMap = {};

        // 1. Customers & Perangkat
        if (modules.includes("customers")) {
            const customers = await prisma.customer.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                orderBy: { id: "asc" }
            });
            const perangkats = await prisma.perangkat.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                orderBy: { id: "asc" }
            });
            dataMap["Pelanggan"] = customers;
            dataMap["Perangkat"] = perangkats;
        }

        // 2. Tiket Servis, Diagnosis, Log, Penggunaan Sparepart
        if (modules.includes("tiketServis")) {
            const tikets = await prisma.tiketServis.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                include: {
                    perangkat: {
                        include: { customer: true }
                    },
                    teknisi: { select: { nama: true } }
                },
                orderBy: { id: "asc" }
            });

            // Flatten for clean spreadsheet
            dataMap["Tiket_Servis"] = tikets.map(t => ({
                id: t.id,
                nomor_tiket: t.nomor_tiket,
                tanggal_masuk: t.created_at,
                customer: t.perangkat?.customer?.nama || "-",
                no_telepon: t.perangkat?.customer?.nomor_telepon || "-",
                perangkat: `${t.perangkat?.merek || ""} ${t.perangkat?.model || ""}`.trim(),
                serial_number: t.perangkat?.serial_number || "-",
                teknisi: t.teknisi?.nama || "Belum Ditugaskan",
                status: t.status,
                keluhan: t.keluhan,
                kelengkapan: t.kelengkapan || "-",
                durasi_garansi: t.durasi_garansi || "1 Bulan",
                tgl_selesai: t.completed_at || "-",
                tgl_diambil: t.tgl_diambil || "-",
                sla_paket: t.sla_paket || "reguler",
                kategori_perbaikan: t.kategori_perbaikan || "Umum",
                is_garansi_claim: t.is_garansi_claim ? "Ya" : "Tidak"
            }));

            const diagnosis = await prisma.diagnosis.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                orderBy: { id: "asc" }
            });
            dataMap["Diagnosis"] = diagnosis;

            const logPerbaikan = await prisma.logPerbaikan.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                orderBy: { id: "asc" }
            });
            dataMap["Log_Perbaikan"] = logPerbaikan;
        }

        // 3. Invoices & Retail POS Line Items
        if (modules.includes("invoices")) {
            const invoices = await prisma.invoice.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                include: {
                    customer: { select: { nama: true, nomor_telepon: true } },
                    tiket: {
                        include: {
                            perangkat: { include: { customer: true } }
                        }
                    },
                    items: { orderBy: { id: "asc" } }
                },
                orderBy: { id: "asc" }
            });

            dataMap["Invoice"] = invoices.map(inv => ({
                id: inv.id,
                tipe_invoice: inv.tipe_invoice || "servis",
                nomor_bon: inv.nomor_bon || "-",
                nomor_tiket: inv.tiket?.nomor_tiket || "-",
                customer: inv.tiket?.perangkat?.customer?.nama || inv.customer?.nama || inv.customer_nama || "Walk-in Cash",
                kasir_nama: inv.kasir_nama || "-",
                biaya_jasa: inv.biaya_jasa,
                biaya_sparepart: inv.biaya_sparepart,
                diskon: inv.diskon || 0,
                total_biaya: inv.total_biaya,
                status_pembayaran: inv.status_pembayaran,
                metode_pembayaran: inv.metode_pembayaran,
                tanggal_invoice: inv.created_at
            }));

            const flatItems = [];
            for (const inv of invoices) {
                for (const it of inv.items || []) {
                    flatItems.push({
                        id: it.id,
                        invoice_id: inv.id,
                        nomor_bon: inv.nomor_bon || `INV-${String(inv.id).padStart(4, "0")}`,
                        nama_item: it.nama_item,
                        kategori: it.kategori || "-",
                        kode_barang: it.kode_barang || "-",
                        jumlah: it.jumlah,
                        harga_modal: it.harga_modal,
                        harga_satuan: it.harga_satuan,
                        subtotal: it.subtotal,
                        penjual_nama: it.penjual_nama || inv.kasir_nama || "-",
                        tanggal_invoice: inv.created_at
                    });
                }
            }
            if (flatItems.length > 0) {
                dataMap["Invoice_Item"] = flatItems;
            }
        }

        // 4. Spareparts & Restock
        if (modules.includes("spareparts")) {
            const brands = await prisma.brand.findMany({ orderBy: { id: "asc" } });
            const spareparts = await prisma.sparepart.findMany({
                include: { brand: true },
                orderBy: { id: "asc" }
            });
            const restockLogs = await prisma.restockLog.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                orderBy: { id: "desc" }
            });

            dataMap["Brand_Merek"] = brands;
            dataMap["Sparepart"] = spareparts.map(sp => ({
                id: sp.id,
                nama: sp.nama,
                merek: sp.brand?.nama || "Lainnya",
                kategori: sp.kategori,
                stok: sp.stok,
                harga_beli_hpp: sp.harga_beli,
                harga_jual: sp.harga,
                margin_profit: sp.harga - sp.harga_beli,
                created_at: sp.created_at
            }));
            dataMap["Log_Restok"] = restockLogs;
        }

        // 5. Activity Logs (Audit Trail)
        if (modules.includes("activityLogs")) {
            const activityLogs = await prisma.activityLog.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                orderBy: { id: "desc" },
                take: 5000 // Safe cap
            });
            dataMap["Log_Aktivitas"] = activityLogs;
        }

        // 6. Loaner Device Pool
        if (modules.includes("loaner")) {
            const loanerDevices = await prisma.loanerDevice.findMany({ orderBy: { id: "asc" } });
            const loanerRecords = await prisma.loanerRecord.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                orderBy: { id: "desc" }
            });
            dataMap["Unit_Pinjaman"] = loanerDevices;
            dataMap["Peminjaman_Loaner"] = loanerRecords;
        }

        // 7. RMA Klaim Distributor
        if (modules.includes("rma")) {
            const rmaRecords = await prisma.supplierRma.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                orderBy: { id: "desc" }
            });
            dataMap["Klaim_RMA_Supplier"] = rmaRecords;
        }

        // 8. Repair Wiki
        if (modules.includes("wikis")) {
            const wikis = await prisma.repairWiki.findMany({ orderBy: { id: "asc" } });
            dataMap["Pustaka_Wiki"] = wikis;
        }

        // 9. Dokumen SOP Operasional
        if (modules.includes("sops")) {
            const sops = await prisma.sopDocument.findMany({ orderBy: { id: "asc" } });
            dataMap["Dokumen_SOP"] = sops;
        }

        // 10. Rekrutmen & HR (Lowongan & Kandidat)
        if (modules.includes("recruitment") || modules.includes("all")) {
            const jobs = await prisma.jobPosting.findMany({ orderBy: { id: "asc" } });
            const applicants = await prisma.applicant.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                include: { job_posting: { select: { kode_posisi: true, judul_posisi: true } } },
                orderBy: { id: "asc" }
            });
            dataMap["Lowongan_Kerja"] = jobs;
            dataMap["Kandidat_Rekrutmen"] = applicants.map((a) => ({
                id: a.id,
                kode_kandidat: a.kode_kandidat || "-",
                posisi: a.job_posting?.judul_posisi || "-",
                nama_lengkap: a.nama_lengkap,
                nomor_telepon: a.nomor_telepon,
                email: a.email || "-",
                pendidikan: a.pendidikan || "-",
                nama_sekolah: a.nama_sekolah || "-",
                jurusan: a.jurusan || "-",
                sumber_lamaran: a.sumber_lamaran || "-",
                status: a.status,
                nilai_akhir: a.nilai_akhir || 0,
                rekomendasi: a.rekomendasi || "Ditahan",
                status_referensi: a.status_referensi || "Menunggu",
                status_uji_coba: a.status_uji_coba || "Menunggu",
                resume_url: a.resume_url || "-",
                tanggal_lamar: a.created_at
            }));
        }

        // 11. Marketing & Promosi
        if (modules.includes("marketing") || modules.includes("all")) {
            const promotions = await prisma.promotion.findMany({ orderBy: { id: "asc" } });
            const campaigns = await prisma.campaignNote.findMany({
                where: dateFilter ? { tanggal_publikasi: dateFilter } : undefined,
                orderBy: { id: "desc" }
            });
            dataMap["Promo_Toko"] = promotions;
            dataMap["Catatan_Kampanye"] = campaigns;
        }

        // 12. Absensi & Cuti Staf
        if (modules.includes("attendance") || modules.includes("all")) {
            const attendances = await prisma.attendanceRecord.findMany({
                where: dateFilter ? { tanggal: dateFilter } : undefined,
                include: { user: { select: { nama: true, username: true } } },
                orderBy: { id: "desc" }
            });
            const leaves = await prisma.leaveRequest.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                include: { user: { select: { nama: true } } },
                orderBy: { id: "desc" }
            });
            dataMap["Absensi_Staf"] = attendances.map((a) => ({
                id: a.id,
                staf: a.user?.nama || "-",
                tanggal: a.tanggal,
                jam_masuk: a.jam_masuk,
                jam_pulang: a.jam_pulang,
                status: a.status,
                menit_keterlambatan: a.menit_keterlambatan,
                durasi_kerja_menit: a.durasi_kerja_menit,
                is_in_radius_masuk: a.is_in_radius_masuk
            }));
            dataMap["Pengajuan_Cuti"] = leaves.map((l) => ({
                id: l.id,
                staf: l.user?.nama || "-",
                jenis: l.jenis,
                tanggal_mulai: l.tanggal_mulai,
                tanggal_selesai: l.tanggal_selesai,
                status: l.status,
                alasan: l.alasan || "-"
            }));
        }

        // 13. Keuangan (Shift Kasir, Pengeluaran OpEx, Payroll)
        if (modules.includes("invoices") || modules.includes("finance") || modules.includes("all")) {
            const [shifts, expenses, payrolls] = await Promise.all([
                prisma.cashRegisterShift.findMany({ where: dateFilter ? { created_at: dateFilter } : undefined, orderBy: { id: "desc" } }),
                prisma.operationalExpense.findMany({ where: dateFilter ? { tanggal: dateFilter } : undefined, orderBy: { id: "desc" } }),
                prisma.payrollRecord.findMany({ orderBy: [{ periode: "desc" }, { id: "asc" }] }),
            ]);
            if (shifts.length > 0) dataMap["Shift_Kasir"] = shifts;
            if (expenses.length > 0) dataMap["Pengeluaran_OpEx"] = expenses;
            if (payrolls.length > 0) dataMap["Payroll_Staf"] = payrolls;
        }

        // 14. Unit Lelang / Refurbish
        if (modules.includes("spareparts") || modules.includes("refurbish") || modules.includes("all")) {
            const units = await prisma.refurbishUnit.findMany({ orderBy: { id: "desc" } });
            if (units.length > 0) dataMap["Unit_Lelang_Refurbish"] = units;
        }

        // 15. Log WhatsApp Gateway
        if (modules.includes("activityLogs") || modules.includes("whatsapp") || modules.includes("all")) {
            const waLogs = await prisma.whatsappLog.findMany({
                where: dateFilter ? { created_at: dateFilter } : undefined,
                orderBy: { id: "desc" },
                take: 1000,
            });
            if (waLogs.length > 0) dataMap["Log_WhatsApp"] = waLogs;
        }

        // Record backup in Activity Log
        const userNama = req.user?.nama || "Admin";
        const userId = req.user?.id;
        const dateDesc = dateRange === "all" ? "Seluruh Waktu" : `Rentang: ${dateRange}`;

        await prisma.activityLog.create({
            data: {
                user_id: userId,
                user_nama: userNama,
                action: `Backup Database (${format.toUpperCase()}): ${modules.length} modul diekspor [${dateDesc}]`,
                entity: "database"
            }
        });

        const dateTag = new Date().toISOString().split("T")[0];
        const baseFilename = `Yangversa_Backup_${dateTag}`;

        // Return based on requested format
        if (format === "sql") {
            const sqlContent = generateSqlDump(dataMap);
            res.setHeader("Content-Type", "application/sql");
            res.setHeader("Content-Disposition", `attachment; filename="${baseFilename}.sql"`);
            return res.send(sqlContent);
        }

        if (format === "json") {
            const jsonOutput = {
                metadata: {
                    title: "YVS Computer Database Snapshot",
                    exported_at: new Date().toISOString(),
                    exported_by: userNama,
                    date_range: dateRange,
                    modules_included: modules
                },
                data: dataMap
            };
            res.setHeader("Content-Type", "application/json");
            res.setHeader("Content-Disposition", `attachment; filename="${baseFilename}.json"`);
            return res.send(JSON.stringify(jsonOutput, null, 2));
        }

        // Default: Return structured tables for Client-Side multi-sheet XLSX building
        return res.json({
            success: true,
            format: "excel",
            filename: `${baseFilename}.xlsx`,
            modulesCount: Object.keys(dataMap).length,
            sheets: dataMap,
            exportedAt: new Date().toISOString()
        });

    } catch (error) {
        console.error("Error exportDatabase:", error);
        return res.status(500).json({ message: "Gagal mengekspor database", error: error.message });
    }
}

/**
 * Clean up old activity logs to optimize database performance
 * POST /api/database/cleanup-logs
 */
async function cleanupLogs(req, res) {
    try {
        const { olderThanDays = 365 } = req.body;
        const days = Math.max(30, Number(olderThanDays) || 365);

        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - days);

        const deleted = await prisma.activityLog.deleteMany({
            where: {
                created_at: {
                    lt: cutoffDate
                }
            }
        });

        const userNama = req.user?.nama || "Admin";
        await prisma.activityLog.create({
            data: {
                user_id: req.user?.id,
                user_nama: userNama,
                action: `Pembersihan Data: Menghapus ${deleted.count} log aktivitas lama (> ${days} hari)`,
                entity: "database"
            }
        });

        return res.json({
            message: `Berhasil membersihkan ${deleted.count} rekaman log aktivitas lama (> ${days} hari)`,
            deletedCount: deleted.count
        });
    } catch (error) {
        console.error("Error cleanupLogs:", error);
        return res.status(500).json({ message: "Gagal membersihkan log aktivitas", error: error.message });
    }
}

/**
 * Seed realistic dummy data across all modules without deleting existing data
 * POST /api/database/seed-dummy
 */
async function seedDummy(req, res) {
    try {
        const appendRealisticDummy = require("../../scripts/append_realistic_dummy");
        const result = await appendRealisticDummy();
        return res.json({
            message: `Berhasil menambahkan data realistis baru (${result.ticketsAdded} tiket, ${result.customersAdded} pelanggan & perangkat) tanpa menghapus data lama!`,
            result
        });
    } catch (error) {
        console.error("Error seedDummy:", error);
        return res.status(500).json({ message: "Gagal menambahkan data dummy", error: error.message });
    }
}

/**
 * Run safe normalization and deduplication cleanup across all database records
 * POST /api/database/normalize-existing
 */
async function normalizeExisting(req, res) {
    try {
        const runNormalization = require("../../scripts/normalize_database");
        const dryRun = req.body?.dryRun === true;
        const stats = await runNormalization({ dryRun });
        if (dryRun) return res.json({ mode: "dry-run", stats });
        return res.json({
            message: `Normalisasi selesai! Standarisasi berhasil diterapkan: ${stats.customersUpdated} customer, ${stats.perangkatsUpdated} perangkat, ${stats.brandsUpdated} brand (${stats.brandsMerged} digabung), ${stats.sparepartsUpdated} sparepart, ${stats.suppliersUpdated} supplier, dan ${stats.usersUpdated} user.`,
            stats
        });
    } catch (error) {
        console.error("Error normalizeExisting:", error);
        return res.status(500).json({ message: "Gagal menormalisasi database", error: error.message });
    }
}

const { parseCsv, runBpbsMigration } = require("../../scripts/migrate-bpbs");

/**
 * POST /api/database/import-bpbs
 * Super Admin only: Dry-run or apply BPBS CSV/Excel migration (+ optional scoped dummy cleanup).
 */
async function importBpbs(req, res) {
    try {
        const { files, apply = false, cleanDummy = false, reconcile = false } = req.body || {};
        if (typeof apply !== "boolean" || typeof cleanDummy !== "boolean" || typeof reconcile !== "boolean") {
            return res.status(400).json({ message: "Pilihan impor harus berupa boolean." });
        }
        if (!Array.isArray(files) || files.length === 0) {
            return res.status(400).json({ message: "Pilih minimal satu file CSV atau Excel (.xlsx) untuk dimigrasi." });
        }
        if (files.length > 36) {
            return res.status(400).json({ message: "Maksimal 36 sheet/file per proses impor." });
        }

        const sheets = files
            .filter(f => f && typeof f.content === "string" && f.content.trim().length > 0)
            .map((f, idx) => ({
                sheetName: String(f.name || `Sheet-${idx + 1}`).replace(/\.csv$/i, ""),
                rows: parseCsv(f.content)
            }));

        if (!sheets.length) {
            return res.status(400).json({ message: "Isi file CSV/sheet kosong atau tidak dapat dibaca." });
        }

        const result = await runBpbsMigration(sheets, {
            apply,
            cleanDummy,
            reconcile
        });

        if (apply) {
            await prisma.activityLog.create({
                data: {
                    user_id: req.user?.id || null,
                    user_nama: req.user?.nama || "Super Admin",
                    action: reconcile
                        ? `Rekonsiliasi BPBS (${result.report.ticketsToUpdate} tiket, ${result.report.customerPhonesToUpdate} nomor telepon)`
                        : `Migrasi BPBS (${result.imported.createdTickets} tiket, ${result.imported.createdCustomers} pelanggan)`,
                    entity: "Database"
                }
            }).catch(() => {});
        }

        return res.json({
            message: reconcile ? (apply ? "Rekonsiliasi BPBS selesai." : "Simulasi rekonsiliasi BPBS selesai.") : apply
                ? `Migrasi selesai: ${result.imported?.createdTickets || 0} tiket dan ${result.imported?.createdCustomers || 0} pelanggan berhasil diimpor.`
                : `Simulasi dry-run selesai: ${result.preview?.validTicketsToImport || 0} tiket siap diimpor.`,
            ...result
        });
    } catch (error) {
        if (error.statusCode === 400) {
            return res.status(400).json({ message: error.message });
        }
        console.error("Error in importBpbs:", error);
        return res.status(500).json({ message: "Gagal memproses migrasi BPBS", error: error.message });
    }
}

module.exports = {
    getStats,
    exportData,
    cleanupLogs,
    seedDummy,
    normalizeExisting,
    importBpbs
};

