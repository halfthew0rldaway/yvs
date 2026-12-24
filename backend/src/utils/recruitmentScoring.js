/**
 * KomputerAwet Documented Recruitment Scoring & Governance Engine
 * Derived directly from KomputerAwet_Sistem_Rekrutmen_Terdokumentasi.xlsx (15_PENGATURAN & PETUNJUK_PENGGUNAAN).
 *
 * Weights (100%):
 *  - Penyaringan: 10%
 *  - Wawancara:   20%
 *  - Tes Logika:  15% (Minimum pass: 60)
 *  - Tes Teknis:  20% (Minimum pass: 60)
 *  - Tes Praktik: 35% (Minimum pass: 70)
 *
 * Decision Gates (non-weighted, mandatory):
 *  - Cek Referensi: "Terverifikasi"
 *  - Uji Coba Kerja: "Lulus"
 *
 * Overall Minimum: Nilai Akhir >= 70 (Sangat Direkomendasikan >= 85)
 */

const RECRUITMENT_WEIGHTS = {
    penyaringan: 0.1,
    wawancara: 0.2,
    logika: 0.15,
    teknis: 0.2,
    praktik: 0.35,
};

const RECRUITMENT_THRESHOLDS = {
    akhir_min: 70,
    sangat_direkomendasikan_min: 85,
    logika_min: 60,
    teknis_min: 60,
    praktik_min: 70,
};

const REFERENCE_STATUSES = ["Menunggu", "Terverifikasi", "Bermasalah", "Tidak Ada"];
const TRIAL_STATUSES = ["Menunggu", "Lulus", "Tidak Lulus"];
const RECOMMENDATION_VALUES = [
    "Sangat Direkomendasikan",
    "Direkomendasikan",
    "Ditahan",
    "Tidak Direkomendasikan",
];
const DOC_STATUSES = ["Belum", "Proses", "Selesai", "Ditolak"];
const DOC_KEYS = ["offering_letter", "pkwt", "nda", "kode_etik"];

function clampScore(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return 0;
    if (n > 100) return 100;
    return Math.round(n);
}

/**
 * Evaluate a candidate's weighted score, threshold checks, mandatory gates, and recommendation.
 */
function evaluateRecruitmentScore(input = {}) {
    const penyaringan = clampScore(input.skor_penyaringan);
    // Fallback to legacy skor_attitude if skor_wawancara is 0 and skor_attitude > 0
    const wawancara = clampScore(
        input.skor_wawancara > 0 ? input.skor_wawancara : (input.skor_attitude || 0)
    );
    const logika = clampScore(input.skor_logika);
    const teknis = clampScore(input.skor_teknis);
    const praktik = clampScore(input.skor_praktik);

    const statusReferensi = REFERENCE_STATUSES.includes(input.status_referensi)
        ? input.status_referensi
        : "Menunggu";
    const statusUjiCoba = TRIAL_STATUSES.includes(input.status_uji_coba)
        ? input.status_uji_coba
        : "Menunggu";

    const rawWeighted =
        penyaringan * RECRUITMENT_WEIGHTS.penyaringan +
        wawancara * RECRUITMENT_WEIGHTS.wawancara +
        logika * RECRUITMENT_WEIGHTS.logika +
        teknis * RECRUITMENT_WEIGHTS.teknis +
        praktik * RECRUITMENT_WEIGHTS.praktik;
    const nilai_akhir = Math.round(rawWeighted * 10) / 10;

    const failedReasons = [];
    const pendingReasons = [];

    const hasAnyScore = penyaringan > 0 || wawancara > 0 || logika > 0 || teknis > 0 || praktik > 0;
    const allComponentsScored = penyaringan > 0 && wawancara > 0 && logika > 0 && teknis > 0 && praktik > 0;

    if (logika > 0 && logika < RECRUITMENT_THRESHOLDS.logika_min) {
        failedReasons.push(`Nilai Logika (${logika}) di bawah ambang minimum ${RECRUITMENT_THRESHOLDS.logika_min}`);
    } else if (logika === 0) {
        pendingReasons.push("Tes Logika belum dinilai");
    }

    if (teknis > 0 && teknis < RECRUITMENT_THRESHOLDS.teknis_min) {
        failedReasons.push(`Nilai Teknis (${teknis}) di bawah ambang minimum ${RECRUITMENT_THRESHOLDS.teknis_min}`);
    } else if (teknis === 0) {
        pendingReasons.push("Tes Teknis belum dinilai");
    }

    if (praktik > 0 && praktik < RECRUITMENT_THRESHOLDS.praktik_min) {
        failedReasons.push(`Nilai Praktik (${praktik}) di bawah ambang minimum ${RECRUITMENT_THRESHOLDS.praktik_min}`);
    } else if (praktik === 0) {
        pendingReasons.push("Tes Praktik belum dinilai");
    }

    if (penyaringan === 0) pendingReasons.push("Penyaringan belum dinilai");
    if (wawancara === 0) pendingReasons.push("Wawancara belum dinilai");

    if (statusReferensi === "Bermasalah") {
        failedReasons.push("Cek Referensi bermasalah");
    } else if (statusReferensi !== "Terverifikasi") {
        pendingReasons.push(`Cek Referensi: ${statusReferensi}`);
    }

    if (statusUjiCoba === "Tidak Lulus") {
        failedReasons.push("Uji Coba Kerja tidak lulus");
    } else if (statusUjiCoba !== "Lulus") {
        pendingReasons.push(`Uji Coba Kerja: ${statusUjiCoba}`);
    }

    if (allComponentsScored && nilai_akhir < RECRUITMENT_THRESHOLDS.akhir_min) {
        failedReasons.push(`Nilai Akhir (${nilai_akhir}) di bawah ambang minimum ${RECRUITMENT_THRESHOLDS.akhir_min}`);
    }

    let rekomendasi = "Ditahan";
    if (failedReasons.length > 0) {
        rekomendasi = "Tidak Direkomendasikan";
    } else if (!hasAnyScore || pendingReasons.length > 0) {
        rekomendasi = "Ditahan";
    } else if (nilai_akhir >= RECRUITMENT_THRESHOLDS.sangat_direkomendasikan_min) {
        rekomendasi = "Sangat Direkomendasikan";
    } else if (nilai_akhir >= RECRUITMENT_THRESHOLDS.akhir_min) {
        rekomendasi = "Direkomendasikan";
    } else {
        rekomendasi = "Tidak Direkomendasikan";
    }

    return {
        nilai_akhir,
        rekomendasi,
        failed_reasons: failedReasons,
        pending_reasons: pendingReasons,
        all_gates_passed: failedReasons.length === 0 && pendingReasons.length === 0,
    };
}

function sanitizeOnboardingDocs(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;
    const out = {};
    for (const key of DOC_KEYS) {
        const raw = input[key];
        if (!raw || typeof raw !== "object") {
            out[key] = { status: "Belum", url: null, tanggal: null };
            continue;
        }
        const status = DOC_STATUSES.includes(raw.status) ? raw.status : "Belum";
        let url = null;
        if (typeof raw.url === "string" && raw.url.trim()) {
            try {
                const parsed = new URL(raw.url.trim());
                if (["http:", "https:"].includes(parsed.protocol)) {
                    url = raw.url.trim().slice(0, 255);
                }
            } catch {
                url = null;
            }
        }
        const tanggal = typeof raw.tanggal === "string" && /^\d{4}-\d{2}-\d{2}/.test(raw.tanggal.trim())
            ? raw.tanggal.trim().slice(0, 10)
            : null;
        out[key] = { status, url, tanggal };
    }
    return out;
}

function summarizeOnboardingDocs(docs) {
    if (!docs || typeof docs !== "object") {
        return { complete: 0, total: DOC_KEYS.length, status: "Belum Dimulai" };
    }
    const statuses = DOC_KEYS.map((k) => docs[k]?.status || "Belum");
    const complete = statuses.filter((s) => s === "Selesai").length;
    const rejected = statuses.some((s) => s === "Ditolak");
    const started = statuses.some((s) => s !== "Belum");
    const status = rejected
        ? "Ditolak"
        : complete === DOC_KEYS.length
        ? "Lengkap"
        : started
        ? "Dalam Proses"
        : "Belum Dimulai";
    return { complete, total: DOC_KEYS.length, status };
}

module.exports = {
    RECRUITMENT_WEIGHTS,
    RECRUITMENT_THRESHOLDS,
    REFERENCE_STATUSES,
    TRIAL_STATUSES,
    RECOMMENDATION_VALUES,
    DOC_STATUSES,
    DOC_KEYS,
    evaluateRecruitmentScore,
    sanitizeOnboardingDocs,
    summarizeOnboardingDocs,
};
