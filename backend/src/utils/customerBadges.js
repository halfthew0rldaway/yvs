/**
 * Utility untuk Menghitung Statistik dan Badge Reputasi Pelanggan
 * Berdasarkan akumulasi rekam jejak servis di seluruh unit perangkat miliknya
 * Mendukung kustomisasi manual oleh Admin (bisa dipilih lebih dari 1 atau dihilangkan)
 */

const ALL_BADGES = {
    revisi_acc_risk: {
        id: "revisi_acc_risk",
        label: "Perhatian: Sering Revisi ACC",
        shortLabel: "Sering Revisi ACC",
        icon: "AlertTriangle",
        colorClass: "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100",
        dotColor: "bg-rose-500",
        priority: 1, // Prioritas paling atas agar langsung terlihat
        description: "Pelanggan memiliki rekam jejak membatalkan atau merubah kesepakatan persetujuan (ACC) setelah perbaikan selesai dikerjakan.",
        sopGuidance: "Wajibkan konfirmasi tertulis / SPK fisik atau uang muka (DP) minimal 50% sebelum teknisi memulai pengerjaan fisik."
    },
    vip_loyal: {
        id: "vip_loyal",
        label: "Loyal VIP Customer",
        shortLabel: "VIP Customer",
        icon: "Crown",
        colorClass: "bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100",
        dotColor: "bg-purple-500",
        priority: 2,
        description: "Pelanggan prioritas tinggi dengan loyalitas dan rekam jejak servis paling sering di YVS Computer.",
        sopGuidance: "Prioritaskan antrean pengerjaan, tawarkan diskon loyalitas, dan berikan layanan garansi fleksibel."
    },
    repeat_customer: {
        id: "repeat_customer",
        label: "Repeat Customer",
        shortLabel: "Langganan",
        icon: "RotateCw",
        colorClass: "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100",
        dotColor: "bg-blue-500",
        priority: 3,
        description: "Pelanggan reguler yang telah mempercayakan perbaikan perangkat lebih dari 1 kali.",
        sopGuidance: "Apresiasi repeat order pelanggan dan berikan saran perawatan berkala untuk perangkat lainnya."
    },
    reliable_customer: {
        id: "reliable_customer",
        label: "Pelanggan Kooperatif",
        shortLabel: "Kooperatif",
        icon: "ShieldCheck",
        colorClass: "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100",
        dotColor: "bg-emerald-500",
        priority: 4,
        description: "Selalu konsisten dengan persetujuan penawaran tanpa pernah membatalkan atau merevisi ACC.",
        sopGuidance: "Pertahankan transparansi estimasi dan berikan estimasi waktu yang akurat."
    },
    multi_device: {
        id: "multi_device",
        label: "Multi-Device Client",
        shortLabel: "Multi Unit",
        icon: "Layers",
        colorClass: "bg-cyan-50 text-cyan-700 border-cyan-200 hover:bg-cyan-100",
        dotColor: "bg-cyan-500",
        priority: 5,
        description: "Memiliki banyak unit perangkat yang terdaftar di database bengkel (kategori kantor/keluarga).",
        sopGuidance: "Potensi klien kantor/korporat/keluarga. Tawarkan paket bundling servis berkala."
    },
    new_customer: {
        id: "new_customer",
        label: "Pelanggan Baru",
        shortLabel: "Baru",
        icon: "UserPlus",
        colorClass: "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100",
        dotColor: "bg-slate-400",
        priority: 6,
        description: "Pelanggan baru terdaftar yang sedang dalam tahap pengenalan layanan servis bengkel.",
        sopGuidance: "Berikan impresi terbaik, sambut ramah, dan jelaskan rincian SOP garansi dengan transparan."
    }
};

function evaluateBadgeEligibility({ totalPerangkat = 0, tikets = [], totalBelanja = 0 }) {
    const validTikets = tikets.filter(t => t.status !== "dibatalkan");
    const totalTiket = validTikets.length;
    const tiketSelesai = validTikets.filter(t => t.status === "selesai" || t.status === "diambil").length;
    const totalRevisiAcc = tikets.filter(t => t.is_revisi_acc || (t.jml_revisi_acc && t.jml_revisi_acc > 0)).length;
    const revisiRate = totalTiket > 0 ? Math.round((totalRevisiAcc / totalTiket) * 100) : 0;

    const stats = {
        total_perangkat: totalPerangkat,
        total_tiket: totalTiket,
        tiket_selesai: tiketSelesai,
        total_revisi_acc: totalRevisiAcc,
        revisi_rate: revisiRate,
        total_belanja: totalBelanja
    };

    const revisiEligible = totalRevisiAcc >= 2 || (totalRevisiAcc >= 1 && (totalTiket <= 3 || revisiRate >= 30));
    const vipEligible = tiketSelesai >= 5 || totalBelanja >= 5000000;
    const repeatEligible = tiketSelesai >= 2 && tiketSelesai < 5;
    const reliableEligible = tiketSelesai >= 2 && totalRevisiAcc === 0;
    const multiDeviceEligible = totalPerangkat >= 3;
    const newCustomerEligible = totalTiket <= 1 && totalRevisiAcc === 0;

    const formattedBelanja = new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0
    }).format(totalBelanja || 0);

    const eligibility = {
        revisi_acc_risk: {
            eligible: revisiEligible,
            reason: revisiEligible
                ? `Memenuhi syarat (${totalRevisiAcc}x revisi ACC, ${revisiRate}% dari ${totalTiket} tiket)`
                : `Belum memenuhi: saat ini ${totalRevisiAcc}x revisi ACC (${revisiRate}%). Wajib >= 2x revisi ACC, atau >= 1x revisi dengan total tiket <= 3 / rasio >= 30%.`
        },
        vip_loyal: {
            eligible: vipEligible,
            reason: vipEligible
                ? `Memenuhi syarat (${tiketSelesai} tiket selesai, total transaksi ${formattedBelanja})`
                : `Belum memenuhi: baru ${tiketSelesai}/5 tiket selesai dan transaksi ${formattedBelanja} (minimal 5 tiket selesai atau Rp 5.000.000).`
        },
        repeat_customer: {
            eligible: repeatEligible,
            reason: repeatEligible
                ? `Memenuhi syarat (${tiketSelesai} tiket servis selesai)`
                : tiketSelesai >= 5
                    ? `Sudah melampaui kategori Repeat (${tiketSelesai} tiket selesai — masuk kategori VIP).`
                    : `Belum memenuhi: baru ${tiketSelesai} tiket selesai (wajib 2–4 tiket selesai).`
        },
        reliable_customer: {
            eligible: reliableEligible,
            reason: reliableEligible
                ? `Memenuhi syarat (${tiketSelesai} tiket selesai, 0x revisi ACC)`
                : totalRevisiAcc > 0
                    ? `Tidak memenuhi: memiliki ${totalRevisiAcc}x riwayat revisi ACC (wajib 0x revisi ACC).`
                    : `Belum memenuhi: baru ${tiketSelesai}/2 tiket selesai (minimal 2 tiket selesai dengan 0x revisi ACC).`
        },
        multi_device: {
            eligible: multiDeviceEligible,
            reason: multiDeviceEligible
                ? `Memenuhi syarat (${totalPerangkat} unit perangkat terdaftar)`
                : `Belum memenuhi: baru ${totalPerangkat}/3 perangkat terdaftar (minimal 3 perangkat).`
        },
        new_customer: {
            eligible: newCustomerEligible,
            reason: newCustomerEligible
                ? `Memenuhi syarat (${totalTiket} tiket servis, 0x revisi ACC)`
                : totalRevisiAcc > 0
                    ? `Tidak memenuhi: memiliki ${totalRevisiAcc}x riwayat revisi ACC.`
                    : `Tidak memenuhi: sudah memiliki ${totalTiket} tiket servis (maksimal 1 tiket untuk Pelanggan Baru).`
        }
    };

    return { stats, eligibility };
}

function buildEligibleBadgeObject(key, stats) {
    const def = ALL_BADGES[key];
    if (!def) return null;
    if (key === "revisi_acc_risk") {
        return {
            ...def,
            description: `Pelanggan memiliki akumulasi ${stats.total_revisi_acc}x revisi ACC setelah pengerjaan selesai (${stats.revisi_rate}% dari total tiket).`
        };
    }
    if (key === "multi_device") {
        return {
            ...def,
            shortLabel: `${stats.total_perangkat} Unit Terdaftar`
        };
    }
    return { ...def };
}

function computeCustomerStatsAndBadges({ totalPerangkat = 0, tikets = [], totalBelanja = 0, customBadges = null }) {
    const { stats, eligibility } = evaluateBadgeEligibility({ totalPerangkat, tikets, totalBelanja });

    let badges = [];

    // Jika admin telah mengatur badge secara manual (array: bisa kosong [] untuk sembunyikan, atau subset badge yang MEMENUHI SYARAT)
    if (customBadges !== null && customBadges !== undefined) {
        let parsedBadgeKeys = [];
        if (Array.isArray(customBadges)) {
            parsedBadgeKeys = customBadges;
        } else if (typeof customBadges === "string") {
            try {
                const parsed = JSON.parse(customBadges);
                parsedBadgeKeys = Array.isArray(parsed) ? parsed : [];
            } catch {
                parsedBadgeKeys = [];
            }
        }

        const uniqueKeys = [...new Set(parsedBadgeKeys)];
        badges = uniqueKeys
            .filter(key => ALL_BADGES[key] && eligibility[key]?.eligible)
            .map(key => ({
                ...buildEligibleBadgeObject(key, stats),
                isManual: true
            }));
    } else {
        // Otomatis kalkulasi berdasarkan histori rekam jejak yang memenuhi syarat
        for (const key of Object.keys(ALL_BADGES)) {
            if (eligibility[key]?.eligible) {
                badges.push(buildEligibleBadgeObject(key, stats));
            }
        }
    }

    // Urutkan badges berdasarkan prioritas
    badges.sort((a, b) => a.priority - b.priority);

    return {
        stats,
        eligibility,
        badges
    };
}

module.exports = {
    ALL_BADGES,
    evaluateBadgeEligibility,
    computeCustomerStatsAndBadges
};
