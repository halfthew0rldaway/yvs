const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
    evaluateRecruitmentScore,
    sanitizeOnboardingDocs,
    summarizeOnboardingDocs,
} = require("../../src/utils/recruitmentScoring");

describe("WB-REC: KomputerAwet Weighted Recruitment Scoring & Governance", () => {
    it("computes exact 10/20/15/20/35 weighted score and returns Sangat Direkomendasikan at >=85 with passed gates", () => {
        const res = evaluateRecruitmentScore({
            skor_penyaringan: 90,
            skor_wawancara: 85,
            skor_logika: 80,
            skor_teknis: 90,
            skor_praktik: 90,
            status_referensi: "Terverifikasi",
            status_uji_coba: "Lulus",
        });
        // 90*0.1 + 85*0.2 + 80*0.15 + 90*0.2 + 90*0.35 = 9 + 17 + 12 + 18 + 31.5 = 87.5
        assert.equal(res.nilai_akhir, 87.5);
        assert.equal(res.rekomendasi, "Sangat Direkomendasikan");
        assert.equal(res.all_gates_passed, true);
    });

    it("rejects candidate as Tidak Direkomendasikan when Praktik < 70 even if overall weighted score >= 70", () => {
        const res = evaluateRecruitmentScore({
            skor_penyaringan: 95,
            skor_wawancara: 95,
            skor_logika: 90,
            skor_teknis: 90,
            skor_praktik: 65,
            status_referensi: "Terverifikasi",
            status_uji_coba: "Lulus",
        });
        assert.ok(res.nilai_akhir >= 70);
        assert.equal(res.rekomendasi, "Tidak Direkomendasikan");
        assert.ok(res.failed_reasons.some((r) => r.includes("Praktik")));
    });

    it("holds candidate as Ditahan when scores pass but Cek Referensi or Uji Coba is still Menunggu", () => {
        const res = evaluateRecruitmentScore({
            skor_penyaringan: 80,
            skor_wawancara: 80,
            skor_logika: 75,
            skor_teknis: 80,
            skor_praktik: 80,
            status_referensi: "Menunggu",
            status_uji_coba: "Menunggu",
        });
        assert.equal(res.nilai_akhir, 79.3);
        assert.equal(res.rekomendasi, "Ditahan");
        assert.equal(res.failed_reasons.length, 0);
        assert.equal(res.pending_reasons.length, 2);
    });

    it("sanitizes onboarding documents and summarizes completion status accurately", () => {
        const cleaned = sanitizeOnboardingDocs({
            offering_letter: { status: "Selesai", url: "https://drive.google.com/file/d/abc", tanggal: "2026-12-20" },
            pkwt: { status: "Selesai", url: "javascript:alert(1)" },
            nda: { status: "Proses", url: "" },
            kode_etik: { status: "Belum" },
        });
        assert.equal(cleaned.offering_letter.url, "https://drive.google.com/file/d/abc");
        assert.equal(cleaned.pkwt.url, null); // Blocks unsafe non-http(s) URL
        const summary = summarizeOnboardingDocs(cleaned);
        assert.equal(summary.complete, 2);
        assert.equal(summary.total, 4);
        assert.equal(summary.status, "Dalam Proses");
    });
});
