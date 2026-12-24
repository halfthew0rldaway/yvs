const prisma = require("../config/database");
const { broadcast } = require("../utils/sse");

const EXPENSE_CATEGORIES = [
    "Sewa",
    "Listrik & Air",
    "Internet",
    "Gaji & Tunjangan",
    "Kas Kecil",
    "Alat Kerja",
    "Ongkir & Kurir",
    "Marketing",
    "Lainnya",
];

function startOfWibDay(dateInput) {
    const d = dateInput ? new Date(dateInput) : new Date();
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0));
}

function endOfWibDay(dateInput) {
    const d = dateInput ? new Date(dateInput) : new Date();
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999));
}

async function computeShiftSystemTotals(openedAt, closedAt) {
    const end = closedAt || new Date();
    const [invoices, pettyExpenses] = await Promise.all([
        prisma.invoice.findMany({
            where: {
                created_at: { gte: openedAt, lte: end },
                status_pembayaran: { not: "dibatalkan" },
                OR: [{ tiket_id: null }, { tiket: { status: { not: "dibatalkan" } } }],
            },
            select: { total_biaya: true, nominal_dp: true, status_pembayaran: true, metode_pembayaran: true },
        }),
        prisma.operationalExpense.findMany({
            where: {
                sumber_dana: "kas_laci",
                created_at: { gte: openedAt, lte: end },
            },
            select: { nominal: true },
        }),
    ]);

    let tunai = 0;
    let transfer = 0;
    let qris = 0;
    for (const inv of invoices) {
        const paidAmount = inv.status_pembayaran === "dp_awal" || inv.status_pembayaran === "dp"
            ? Number(inv.nominal_dp || 0)
            : Number(inv.total_biaya || 0);
        const m = String(inv.metode_pembayaran || "Tunai").toLowerCase();
        if (m.includes("qris")) qris += paidAmount;
        else if (m.includes("transfer") || m.includes("bca") || m.includes("mandiri") || m.includes("bri") || m.includes("debit")) transfer += paidAmount;
        else tunai += paidAmount;
    }

    const totalKasKecil = pettyExpenses.reduce((s, e) => s + (Number(e.nominal) || 0), 0);
    return {
        total_tunai_sistem: tunai,
        total_transfer_sistem: transfer,
        total_qris_sistem: qris,
        total_kas_kecil: totalKasKecil,
        transaksi_count: invoices.length,
    };
}

// ==================== 1. TUTUP KASIR HARIAN (SHIFT CLOSING) ====================

async function getActiveShift(req, res) {
    try {
        const shift = await prisma.cashRegisterShift.findFirst({
            where: { status: "buka" },
            orderBy: { opened_at: "desc" },
        });
        if (!shift) return res.json({ active: null });

        const live = await computeShiftSystemTotals(shift.opened_at, new Date());
        const expectedCash = (shift.modal_awal || 0) + live.total_tunai_sistem - live.total_kas_kecil;
        return res.json({
            active: {
                ...shift,
                ...live,
                expected_cash_laci: expectedCash,
            },
        });
    } catch (error) {
        return res.status(500).json({ message: "Gagal memuat shift kasir aktif", error: error.message });
    }
}

async function listShifts(req, res) {
    try {
        const shifts = await prisma.cashRegisterShift.findMany({
            orderBy: { opened_at: "desc" },
            take: 60,
        });
        return res.json(shifts);
    } catch (error) {
        return res.status(500).json({ message: "Gagal memuat riwayat shift kasir", error: error.message });
    }
}

async function openShift(req, res) {
    try {
        const modalAwal = Math.max(0, parseInt(req.body?.modal_awal, 10) || 0);
        const catatan = req.body?.catatan ? String(req.body.catatan).trim().slice(0, 500) : null;

        const existingOpen = await prisma.cashRegisterShift.findFirst({ where: { status: "buka" } });
        if (existingOpen) {
            return res.status(409).json({
                message: `Shift kasir atas nama "${existingOpen.kasir_nama}" masih terbuka. Tutup shift tersebut terlebih dahulu.`,
                active: existingOpen,
            });
        }

        const shift = await prisma.cashRegisterShift.create({
            data: {
                tanggal: startOfWibDay(),
                kasir_id: req.user?.id || null,
                kasir_nama: req.user?.nama || "Kasir",
                modal_awal: modalAwal,
                status: "buka",
                catatan,
            },
        });

        await prisma.activityLog.create({
            data: {
                user_id: req.user?.id || null,
                user_nama: req.user?.nama || "Kasir",
                action: `Buka Shift Kasir (Modal Awal: Rp ${modalAwal.toLocaleString("id-ID")})`,
                entity: "finance",
                entity_id: shift.id,
            },
        });

        broadcast("dashboard:refresh");
        return res.status(201).json({ message: "Shift kasir berhasil dibuka", data: shift });
    } catch (error) {
        return res.status(500).json({ message: "Gagal membuka shift kasir", error: error.message });
    }
}

async function closeShift(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: "ID shift tidak valid" });

        const uangFisik = parseInt(req.body?.uang_fisik_laci, 10);
        if (Number.isNaN(uangFisik) || uangFisik < 0) {
            return res.status(400).json({ message: "Nominal uang fisik di laci wajib diisi (angka >= 0)" });
        }
        const catatan = req.body?.catatan ? String(req.body.catatan).trim().slice(0, 1000) : null;

        const shift = await prisma.cashRegisterShift.findUnique({ where: { id } });
        if (!shift) return res.status(404).json({ message: "Shift kasir tidak ditemukan" });
        if (shift.status === "tutup") return res.status(409).json({ message: "Shift kasir ini sudah ditutup sebelumnya" });

        const closedAt = new Date();
        const totals = await computeShiftSystemTotals(shift.opened_at, closedAt);
        const expectedCash = (shift.modal_awal || 0) + totals.total_tunai_sistem - totals.total_kas_kecil;
        const selisih = uangFisik - expectedCash;

        const updated = await prisma.cashRegisterShift.update({
            where: { id },
            data: {
                total_tunai_sistem: totals.total_tunai_sistem,
                total_transfer_sistem: totals.total_transfer_sistem,
                total_qris_sistem: totals.total_qris_sistem,
                total_kas_kecil: totals.total_kas_kecil,
                uang_fisik_laci: uangFisik,
                selisih,
                status: "tutup",
                catatan: catatan || shift.catatan,
                closed_at: closedAt,
            },
        });

        await prisma.activityLog.create({
            data: {
                user_id: req.user?.id || null,
                user_nama: req.user?.nama || "Kasir",
                action: `Tutup Shift Kasir #${id} (Fisik: Rp ${uangFisik.toLocaleString("id-ID")}, Selisih: Rp ${selisih.toLocaleString("id-ID")})`,
                entity: "finance",
                entity_id: id,
            },
        });

        broadcast("dashboard:refresh");
        return res.json({
            message: selisih === 0 ? "Tutup kasir selesai — Kas laci klop 100%!" : `Tutup kasir selesai (Selisih: Rp ${selisih.toLocaleString("id-ID")})`,
            data: { ...updated, expected_cash_laci: expectedCash },
        });
    } catch (error) {
        return res.status(500).json({ message: "Gagal menutup shift kasir", error: error.message });
    }
}

// ==================== 2. PENGELUARAN OPERASIONAL (OpEx) & LABA BERSIH ====================

async function listExpenses(req, res) {
    try {
        const { startDate, endDate, kategori } = req.query;
        const where = {};
        if (kategori && kategori !== "all") where.kategori = String(kategori);
        if (startDate || endDate) {
            where.tanggal = {};
            if (startDate) where.tanggal.gte = startOfWibDay(startDate);
            if (endDate) where.tanggal.lte = endOfWibDay(endDate);
        }
        const rows = await prisma.operationalExpense.findMany({
            where,
            orderBy: [{ tanggal: "desc" }, { id: "desc" }],
            take: 300,
        });
        const totalNominal = rows.reduce((s, r) => s + (Number(r.nominal) || 0), 0);
        return res.json({ data: rows, totalNominal, categories: EXPENSE_CATEGORIES });
    } catch (error) {
        return res.status(500).json({ message: "Gagal memuat daftar pengeluaran", error: error.message });
    }
}

async function createExpense(req, res) {
    try {
        const { tanggal, kategori, deskripsi, nominal, metode_pembayaran = "Tunai", sumber_dana = "rekening_toko", bukti_url = null } = req.body || {};
        const cleanDesc = String(deskripsi || "").trim().slice(0, 255);
        const amount = parseInt(nominal, 10);
        if (!cleanDesc) return res.status(400).json({ message: "Deskripsi pengeluaran wajib diisi" });
        if (Number.isNaN(amount) || amount <= 0) return res.status(400).json({ message: "Nominal pengeluaran harus lebih dari 0" });

        const validCat = EXPENSE_CATEGORIES.includes(kategori) ? kategori : "Lainnya";
        const validSumber = ["kas_laci", "rekening_toko"].includes(sumber_dana) ? sumber_dana : "rekening_toko";

        let activeShiftId = null;
        if (validSumber === "kas_laci") {
            const activeShift = await prisma.cashRegisterShift.findFirst({ where: { status: "buka" }, select: { id: true } });
            activeShiftId = activeShift?.id || null;
        }

        const created = await prisma.operationalExpense.create({
            data: {
                tanggal: tanggal ? startOfWibDay(tanggal) : startOfWibDay(),
                kategori: validCat,
                deskripsi: cleanDesc,
                nominal: amount,
                metode_pembayaran: String(metode_pembayaran || "Tunai").trim().slice(0, 50),
                sumber_dana: validSumber,
                shift_id: activeShiftId,
                bukti_url: bukti_url ? String(bukti_url).trim().slice(0, 255) : null,
                user_id: req.user?.id || null,
                user_nama: req.user?.nama || "Staff",
            },
        });

        await prisma.activityLog.create({
            data: {
                user_id: req.user?.id || null,
                user_nama: req.user?.nama || "Staff",
                action: `Catat Pengeluaran [${validCat}] Rp ${amount.toLocaleString("id-ID")}: ${cleanDesc.slice(0, 100)}`,
                entity: "finance",
                entity_id: created.id,
            },
        });

        broadcast("dashboard:refresh");
        return res.status(201).json({ message: "Pengeluaran operasional berhasil dicatat", data: created });
    } catch (error) {
        return res.status(500).json({ message: "Gagal mencatat pengeluaran", error: error.message });
    }
}

async function deleteExpense(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: "ID pengeluaran tidak valid" });
        const existing = await prisma.operationalExpense.findUnique({ where: { id } });
        if (!existing) return res.status(404).json({ message: "Data pengeluaran tidak ditemukan" });
        await prisma.operationalExpense.delete({ where: { id } });
        broadcast("dashboard:refresh");
        return res.json({ message: "Pengeluaran berhasil dihapus" });
    } catch (error) {
        return res.status(500).json({ message: "Gagal menghapus pengeluaran", error: error.message });
    }
}

async function getNetProfitSummary(req, res) {
    try {
        const now = new Date();
        const defaultStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const startDate = req.query.startDate ? new Date(req.query.startDate) : defaultStart;
        const endDate = req.query.endDate ? endOfWibDay(req.query.endDate) : endOfWibDay(now);

        const [invoices, expenses] = await Promise.all([
            prisma.invoice.findMany({
                where: {
                    created_at: { gte: startDate, lte: endDate },
                    status_pembayaran: { not: "dibatalkan" },
                    OR: [{ tiket_id: null }, { tiket: { status: { not: "dibatalkan" } } }],
                },
                select: { total_biaya: true, total_modal: true, tipe_invoice: true, diskon: true },
            }),
            prisma.operationalExpense.findMany({
                where: { tanggal: { gte: startOfWibDay(startDate), lte: endDate } },
                select: { kategori: true, nominal: true },
            }),
        ]);

        const totalOmzet = invoices.reduce((s, i) => s + (i.total_biaya || 0), 0);
        const omzetServis = invoices.filter((i) => i.tipe_invoice !== "retail").reduce((s, i) => s + (i.total_biaya || 0), 0);
        const omzetRetail = invoices.filter((i) => i.tipe_invoice === "retail").reduce((s, i) => s + (i.total_biaya || 0), 0);
        const totalHpp = invoices.reduce((s, i) => s + (i.total_modal || 0), 0);
        const labaKotor = Math.max(0, totalOmzet - totalHpp);
        const totalOpex = expenses.reduce((s, e) => s + (e.nominal || 0), 0);
        const labaBersih = labaKotor - totalOpex;
        const netMarginPersen = totalOmzet > 0 ? Math.round((labaBersih / totalOmzet) * 1000) / 10 : 0;

        const opexByCategoryMap = {};
        for (const e of expenses) {
            opexByCategoryMap[e.kategori] = (opexByCategoryMap[e.kategori] || 0) + (e.nominal || 0);
        }
        const opexByCategory = Object.entries(opexByCategoryMap)
            .map(([kategori, total]) => ({ kategori, total }))
            .sort((a, b) => b.total - a.total);

        return res.json({
            periode: { startDate, endDate },
            totalOmzet,
            omzetServis,
            omzetRetail,
            totalHpp,
            labaKotor,
            totalOpex,
            labaBersih,
            netMarginPersen,
            opexByCategory,
        });
    } catch (error) {
        return res.status(500).json({ message: "Gagal menghitung laporan Laba Bersih", error: error.message });
    }
}

// ==================== 3. PAYROLL & KOMISI TEKNISI OTOMATIS ====================

async function listPayroll(req, res) {
    try {
        const now = new Date();
        const periode = String(req.query.periode || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`).slice(0, 7);
        const rows = await prisma.payrollRecord.findMany({
            where: { periode },
            orderBy: [{ status: "asc" }, { user_nama: "asc" }],
        });
        const totalPayroll = rows.reduce((s, r) => s + (r.total_gaji || 0), 0);
        const totalDibayar = rows.filter((r) => r.status === "dibayar").reduce((s, r) => s + (r.total_gaji || 0), 0);
        return res.json({ periode, data: rows, totalPayroll, totalDibayar });
    } catch (error) {
        return res.status(500).json({ message: "Gagal memuat daftar payroll", error: error.message });
    }
}

async function generatePayroll(req, res) {
    try {
        const now = new Date();
        const periode = String(req.body?.periode || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`).slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(periode)) {
            return res.status(400).json({ message: "Format periode harus YYYY-MM (contoh: 2026-12)" });
        }
        const [yearStr, monthStr] = periode.split("-");
        const start = new Date(Number(yearStr), Number(monthStr) - 1, 1, 0, 0, 0);
        const end = new Date(Number(yearStr), Number(monthStr), 0, 23, 59, 59, 999);

        const defaultCommissionPct = Math.max(0, Math.min(50, Number(req.body?.persen_komisi ?? 10)));
        const potonganPerMenit = Math.max(0, Number(req.body?.potongan_per_menit ?? 1000));

        const [users, attendances, completedTickets] = await Promise.all([
            prisma.user.findMany({
                where: { is_active: true },
                select: { id: true, nama: true, role: true },
                orderBy: { nama: "asc" },
            }),
            prisma.attendanceRecord.findMany({
                where: { tanggal: { gte: start, lte: end } },
                select: { user_id: true, status: true, menit_keterlambatan: true },
            }),
            prisma.tiketServis.findMany({
                where: {
                    teknisi_id: { not: null },
                    status: { in: ["selesai", "diambil"] },
                    invoice: {
                        is: {
                            status_pembayaran: { not: "dibatalkan" },
                            created_at: { gte: start, lte: end },
                        },
                    },
                },
                select: {
                    teknisi_id: true,
                    invoice: { select: { biaya_jasa: true } },
                },
            }),
        ]);

        const attMap = new Map();
        for (const a of attendances) {
            if (!attMap.has(a.user_id)) attMap.set(a.user_id, { hadir: 0, terlambatMenit: 0 });
            const entry = attMap.get(a.user_id);
            if (["hadir", "terlambat", "pulang_cepat"].includes(a.status)) entry.hadir += 1;
            entry.terlambatMenit += Number(a.menit_keterlambatan || 0);
        }

        const revMap = new Map();
        for (const t of completedTickets) {
            const jasa = Number(t.invoice?.biaya_jasa || 0);
            revMap.set(t.teknisi_id, (revMap.get(t.teknisi_id) || 0) + jasa);
        }

        const results = [];
        for (const u of users) {
            const existing = await prisma.payrollRecord.findUnique({
                where: { periode_user_id: { periode, user_id: u.id } },
            });
            // Never overwrite already-paid slips
            if (existing && existing.status === "dibayar") {
                results.push(existing);
                continue;
            }

            const att = attMap.get(u.id) || { hadir: 0, terlambatMenit: 0 };
            const totalOmzetServis = revMap.get(u.id) || 0;
            const gajiPokok = existing ? existing.gaji_pokok : 2500000;
            const tunjanganHadir = existing ? existing.tunjangan_hadir : att.hadir * 25000;
            const potonganTerlambat = att.terlambatMenit * potonganPerMenit;
            const persenKomisi = existing ? existing.persen_komisi : (totalOmzetServis > 0 ? defaultCommissionPct : 0);
            const komisiServis = Math.round((totalOmzetServis * persenKomisi) / 100);
            const bonus = existing ? existing.bonus : 0;
            const potonganLain = existing ? existing.potongan_lain : 0;
            const totalGaji = Math.max(0, gajiPokok + tunjanganHadir + komisiServis + bonus - potonganTerlambat - potonganLain);

            const rec = await prisma.payrollRecord.upsert({
                where: { periode_user_id: { periode, user_id: u.id } },
                create: {
                    periode,
                    user_id: u.id,
                    user_nama: u.nama,
                    jabatan: u.role || "Staff",
                    gaji_pokok: gajiPokok,
                    tunjangan_hadir: tunjanganHadir,
                    hari_hadir: att.hadir,
                    menit_terlambat: att.terlambatMenit,
                    potongan_terlambat: potonganTerlambat,
                    total_omzet_servis: totalOmzetServis,
                    persen_komisi: persenKomisi,
                    komisi_servis: komisiServis,
                    bonus,
                    potongan_lain: potonganLain,
                    total_gaji: totalGaji,
                    status: "draft",
                },
                update: {
                    user_nama: u.nama,
                    hari_hadir: att.hadir,
                    menit_terlambat: att.terlambatMenit,
                    potongan_terlambat: potonganTerlambat,
                    total_omzet_servis: totalOmzetServis,
                    komisi_servis: komisiServis,
                    total_gaji: totalGaji,
                },
            });
            results.push(rec);
        }

        return res.json({
            message: `Draft Payroll periode ${periode} berhasil disinkronkan untuk ${results.length} staf aktif.`,
            periode,
            data: results,
        });
    } catch (error) {
        return res.status(500).json({ message: "Gagal menghitung payroll otomatis", error: error.message });
    }
}

async function updatePayroll(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: "ID payroll tidak valid" });
        const existing = await prisma.payrollRecord.findUnique({ where: { id } });
        if (!existing) return res.status(404).json({ message: "Slip gaji tidak ditemukan" });
        if (existing.status === "dibayar") return res.status(409).json({ message: "Slip gaji yang sudah dibayar tidak dapat diubah" });

        const gaji_pokok = req.body.gaji_pokok !== undefined ? Math.max(0, parseInt(req.body.gaji_pokok, 10) || 0) : existing.gaji_pokok;
        const tunjangan_hadir = req.body.tunjangan_hadir !== undefined ? Math.max(0, parseInt(req.body.tunjangan_hadir, 10) || 0) : existing.tunjangan_hadir;
        const potongan_terlambat = req.body.potongan_terlambat !== undefined ? Math.max(0, parseInt(req.body.potongan_terlambat, 10) || 0) : existing.potongan_terlambat;
        const persen_komisi = req.body.persen_komisi !== undefined ? Math.max(0, Math.min(50, Number(req.body.persen_komisi) || 0)) : existing.persen_komisi;
        const komisi_servis = Math.round(((existing.total_omzet_servis || 0) * persen_komisi) / 100);
        const bonus = req.body.bonus !== undefined ? Math.max(0, parseInt(req.body.bonus, 10) || 0) : existing.bonus;
        const potongan_lain = req.body.potongan_lain !== undefined ? Math.max(0, parseInt(req.body.potongan_lain, 10) || 0) : existing.potongan_lain;
        const total_gaji = Math.max(0, gaji_pokok + tunjangan_hadir + komisi_servis + bonus - potongan_terlambat - potongan_lain);
        const catatan = req.body.catatan !== undefined ? String(req.body.catatan || "").trim().slice(0, 500) : existing.catatan;

        const updated = await prisma.payrollRecord.update({
            where: { id },
            data: { gaji_pokok, tunjangan_hadir, potongan_terlambat, persen_komisi, komisi_servis, bonus, potongan_lain, total_gaji, catatan },
        });
        return res.json({ message: "Slip gaji berhasil diperbarui", data: updated });
    } catch (error) {
        return res.status(500).json({ message: "Gagal memperbarui slip gaji", error: error.message });
    }
}

async function payPayroll(req, res) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) return res.status(400).json({ message: "ID payroll tidak valid" });
        const recordOpex = req.body?.catat_ke_opex !== false;

        const updated = await prisma.$transaction(async (tx) => {
            const existing = await tx.payrollRecord.findUnique({ where: { id } });
            if (!existing) throw Object.assign(new Error("Slip gaji tidak ditemukan"), { status: 404 });
            if (existing.status === "dibayar") throw Object.assign(new Error("Slip gaji ini sudah dibayarkan sebelumnya"), { status: 409 });

            const paid = await tx.payrollRecord.update({
                where: { id },
                data: { status: "dibayar", paid_at: new Date() },
            });

            if (recordOpex && paid.total_gaji > 0) {
                await tx.operationalExpense.create({
                    data: {
                        tanggal: startOfWibDay(),
                        kategori: "Gaji & Tunjangan",
                        deskripsi: `Pembayaran Gaji & Komisi ${paid.user_nama} (${paid.periode})`,
                        nominal: paid.total_gaji,
                        metode_pembayaran: "Transfer Bank",
                        sumber_dana: "rekening_toko",
                        user_id: req.user?.id || null,
                        user_nama: req.user?.nama || "Pimpinan",
                    },
                });
            }

            await tx.activityLog.create({
                data: {
                    user_id: req.user?.id || null,
                    user_nama: req.user?.nama || "Pimpinan",
                    action: `Bayar Gaji ${paid.user_nama} (${paid.periode}): Rp ${paid.total_gaji.toLocaleString("id-ID")}`,
                    entity: "finance",
                    entity_id: paid.id,
                },
            });

            return paid;
        });

        broadcast("dashboard:refresh");
        return res.json({ message: `Gaji ${updated.user_nama} berhasil ditandai Dibayar${recordOpex ? " & otomatis dicatat ke OpEx" : ""}.`, data: updated });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        return res.status(500).json({ message: "Gagal memproses pembayaran gaji", error: error.message });
    }
}

module.exports = {
    getActiveShift,
    listShifts,
    openShift,
    closeShift,
    listExpenses,
    createExpense,
    deleteExpense,
    getNetProfitSummary,
    listPayroll,
    generatePayroll,
    updatePayroll,
    payPayroll,
};
