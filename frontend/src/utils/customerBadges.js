import React from "react";
import { 
    AlertTriangle, 
    Crown, 
    RotateCw, 
    ShieldCheck, 
    Layers, 
    UserPlus,
    Sparkles,
    CheckCircle2
} from "lucide-react";

export const BADGE_DEFINITIONS = {
    revisi_acc_risk: {
        id: "revisi_acc_risk",
        label: "Perhatian: Sering Revisi ACC",
        shortLabel: "Sering Revisi ACC",
        icon: AlertTriangle,
        colorClass: "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100",
        dotColor: "bg-rose-500",
        badgeTone: "rose",
        criteria: "Akumulasi revisi ACC >= 2x, ATAU 1x revisi dari total tiket <= 3, ATAU rasio revisi >= 30%.",
        description: "Pelanggan memiliki rekam jejak membatalkan atau merubah kesepakatan persetujuan (ACC) setelah perbaikan selesai dikerjakan.",
        sopGuidance: "Wajibkan konfirmasi tertulis / SPK bertandatangan atau DP minimal 50% di awal sebelum teknisi memulai pengerjaan fisik unit."
    },
    vip_loyal: {
        id: "vip_loyal",
        label: "Loyal VIP Customer",
        shortLabel: "VIP Customer",
        icon: Crown,
        colorClass: "bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100",
        dotColor: "bg-purple-500",
        badgeTone: "purple",
        criteria: "Histori tiket servis selesai >= 5 tiket, ATAU total transaksi >= Rp 5.000.000.",
        description: "Pelanggan prioritas tinggi dengan loyalitas dan rekam jejak servis paling sering di YVS Computer.",
        sopGuidance: "Prioritaskan antrean pengerjaan unit, berikan diskon jasa loyalitas, dan penanganan garansi yang fleksibel."
    },
    repeat_customer: {
        id: "repeat_customer",
        label: "Repeat Customer",
        shortLabel: "Langganan",
        icon: RotateCw,
        colorClass: "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100",
        dotColor: "bg-blue-500",
        badgeTone: "blue",
        criteria: "Histori tiket servis selesai antara 2 hingga 4 tiket.",
        description: "Pelanggan reguler yang telah mempercayakan perbaikan perangkat lebih dari 1 kali.",
        sopGuidance: "Apresiasi repeat order pelanggan, jaga konsistensi kualitas, dan rekomendasikan servis berkala perangkat lainnya."
    },
    reliable_customer: {
        id: "reliable_customer",
        label: "Pelanggan Kooperatif",
        shortLabel: "Kooperatif",
        icon: ShieldCheck,
        colorClass: "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100",
        dotColor: "bg-emerald-500",
        badgeTone: "emerald",
        criteria: "Minimal 2 tiket servis selesai dan 0x riwayat revisi ACC.",
        description: "Pelanggan sangat tertib, konsisten dengan estimasi awal, tanpa pernah membatalkan atau merevisi persetujuan ACC.",
        sopGuidance: "Pertahankan transparansi estimasi biaya dan berikan timeline pengerjaan yang presisi."
    },
    multi_device: {
        id: "multi_device",
        label: "Multi-Device Client",
        shortLabel: "Multi Unit",
        icon: Layers,
        colorClass: "bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100",
        dotColor: "bg-sky-500",
        badgeTone: "sky",
        criteria: "Memiliki 3 unit perangkat atau lebih yang terdaftar di database bengkel.",
        description: "Pelanggan mengelola banyak perangkat sekaligus (kategori kantor, korporasi, UMKM, atau keluarga).",
        sopGuidance: "Tawarkan program corporate maintenance atau paket diskon bundling servis multi-unit."
    },
    new_customer: {
        id: "new_customer",
        label: "Pelanggan Baru",
        shortLabel: "Baru",
        icon: UserPlus,
        colorClass: "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100",
        dotColor: "bg-slate-400",
        badgeTone: "slate",
        criteria: "Maksimal 1 tiket servis dan 0x revisi ACC.",
        description: "Pelanggan baru terdaftar yang sedang merasakan standar layanan YVS Computer untuk pertama kalinya.",
        sopGuidance: "Berikan impresi terbaik, sambut ramah, dan jelaskan SOP garansi serta alur pengerjaan secara transparan."
    }
};

export function evaluateCustomerBadgeEligibility(customer) {
    const perangkatList = customer?.perangkat || [];
    const totalPerangkat = customer?.stats?.total_perangkat ?? perangkatList.length;

    let allTikets = [];
    perangkatList.forEach(p => {
        if (p.tiket_servis && Array.isArray(p.tiket_servis)) {
            allTikets = allTikets.concat(p.tiket_servis);
        }
    });

    const totalTiket = customer?.stats?.total_tiket ?? allTikets.filter(t => t.status !== "dibatalkan").length;
    const tiketSelesai = customer?.stats?.tiket_selesai ?? allTikets.filter(t => t.status === "selesai" || t.status === "diambil").length;
    const totalRevisiAcc = customer?.stats?.total_revisi_acc ?? allTikets.filter(t => t.is_revisi_acc || (t.jml_revisi_acc && t.jml_revisi_acc > 0)).length;
    const totalBelanja = customer?.stats?.total_belanja ?? 0;
    const revisiRate = customer?.stats?.revisi_rate ?? (totalTiket > 0 ? Math.round((totalRevisiAcc / totalTiket) * 100) : 0);

    const formattedBelanja = new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0
    }).format(totalBelanja || 0);

    const revisiEligible = totalRevisiAcc >= 2 || (totalRevisiAcc >= 1 && (totalTiket <= 3 || revisiRate >= 30));
    const vipEligible = tiketSelesai >= 5 || totalBelanja >= 5000000;
    const repeatEligible = tiketSelesai >= 2 && tiketSelesai < 5;
    const reliableEligible = tiketSelesai >= 2 && totalRevisiAcc === 0;
    const multiDeviceEligible = totalPerangkat >= 3;
    const newCustomerEligible = totalTiket <= 1 && totalRevisiAcc === 0;

    return {
        stats: { totalPerangkat, totalTiket, tiketSelesai, totalRevisiAcc, totalBelanja, revisiRate },
        eligibility: {
            revisi_acc_risk: {
                eligible: revisiEligible,
                reason: revisiEligible
                    ? `Memenuhi (${totalRevisiAcc}x revisi ACC, ${revisiRate}%)`
                    : `Saat ini ${totalRevisiAcc}x revisi ACC (${revisiRate}%). Wajib >= 2x revisi ACC, atau >= 1x dengan total tiket <= 3 / rasio >= 30%.`
            },
            vip_loyal: {
                eligible: vipEligible,
                reason: vipEligible
                    ? `Memenuhi (${tiketSelesai} tiket selesai, transaksi ${formattedBelanja})`
                    : `Baru ${tiketSelesai}/5 tiket selesai & transaksi ${formattedBelanja} (minimal 5 tiket selesai atau Rp 5.000.000).`
            },
            repeat_customer: {
                eligible: repeatEligible,
                reason: repeatEligible
                    ? `Memenuhi (${tiketSelesai} tiket servis selesai)`
                    : tiketSelesai >= 5
                        ? `Sudah melampaui kategori Repeat (${tiketSelesai} tiket selesai — masuk VIP).`
                        : `Baru ${tiketSelesai} tiket selesai (wajib 2–4 tiket selesai).`
            },
            reliable_customer: {
                eligible: reliableEligible,
                reason: reliableEligible
                    ? `Memenuhi (${tiketSelesai} tiket selesai, 0x revisi ACC)`
                    : totalRevisiAcc > 0
                        ? `Memiliki ${totalRevisiAcc}x riwayat revisi ACC (wajib 0x revisi ACC).`
                        : `Baru ${tiketSelesai}/2 tiket selesai (minimal 2 tiket selesai dengan 0x revisi ACC).`
            },
            multi_device: {
                eligible: multiDeviceEligible,
                reason: multiDeviceEligible
                    ? `Memenuhi (${totalPerangkat} unit terdaftar)`
                    : `Baru ${totalPerangkat}/3 perangkat terdaftar (minimal 3 perangkat).`
            },
            new_customer: {
                eligible: newCustomerEligible,
                reason: newCustomerEligible
                    ? `Memenuhi (${totalTiket} tiket, 0x revisi ACC)`
                    : totalRevisiAcc > 0
                        ? `Memiliki ${totalRevisiAcc}x riwayat revisi ACC.`
                        : `Sudah memiliki ${totalTiket} tiket servis (maksimal 1 tiket untuk Pelanggan Baru).`
            }
        }
    };
}

/**
 * Helper fallback untuk kalkulasi di frontend jika data stats/badges belum disediakan dari backend
 */
export function computeCustomerBadges(customer) {
    if (!customer) return [];

    const { stats, eligibility } = evaluateCustomerBadgeEligibility(customer);

    // Jika admin telah mengatur badge secara manual (array, bisa kosong [] atau subset badge yang MEMENUHI SYARAT)
    if (customer.custom_badges !== undefined && customer.custom_badges !== null) {
        const badgeKeys = Array.isArray(customer.custom_badges) 
            ? customer.custom_badges 
            : (typeof customer.custom_badges === "string" ? JSON.parse(customer.custom_badges) : []);
        
        return badgeKeys
            .filter(k => BADGE_DEFINITIONS[k] && eligibility[k]?.eligible)
            .map(k => BADGE_DEFINITIONS[k]);
    }

    if (customer.badges && Array.isArray(customer.badges)) {
        return customer.badges;
    }

    const { totalPerangkat, totalRevisiAcc, revisiRate } = stats;
    const badges = [];

    if (eligibility.revisi_acc_risk.eligible) {
        badges.push({
            ...BADGE_DEFINITIONS.revisi_acc_risk,
            description: `Pelanggan memiliki akumulasi ${totalRevisiAcc}x revisi ACC setelah pengerjaan selesai (${revisiRate}% dari total tiket).`
        });
    }

    if (eligibility.vip_loyal.eligible) {
        badges.push(BADGE_DEFINITIONS.vip_loyal);
    }

    if (eligibility.repeat_customer.eligible) {
        badges.push(BADGE_DEFINITIONS.repeat_customer);
    }

    if (eligibility.reliable_customer.eligible) {
        badges.push(BADGE_DEFINITIONS.reliable_customer);
    }

    if (eligibility.multi_device.eligible) {
        badges.push({
            ...BADGE_DEFINITIONS.multi_device,
            shortLabel: `${totalPerangkat} Unit`
        });
    }

    if (eligibility.new_customer.eligible) {
        badges.push(BADGE_DEFINITIONS.new_customer);
    }

    return badges;
}

