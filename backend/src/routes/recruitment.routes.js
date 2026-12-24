const express = require("express");
const rateLimit = require("express-rate-limit");
const { authenticate, requirePermission, requireSuperAdmin } = require("../middleware/auth");
const {
    getOverviewStats,
    getJobPostings,
    getJobById,
    createJobPosting,
    updateJobPosting,
    deleteJobPosting,
    getApplicants,
    getApplicantById,
    createApplicant,
    updateApplicant,
    evaluateApplicant,
    hireApplicant,
    deleteApplicant,
    getPublicJob,
    applyToPublicJob,
    ingestGoogleFormWebhook
} = require("../controllers/recruitment.controller");

const router = express.Router();

router.get("/public/jobs/:id", getPublicJob);
router.post("/public/jobs/:id/applications", rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Terlalu banyak pengajuan. Coba lagi nanti." }
}), applyToPublicJob);
router.post("/webhook/google-form", rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Batas request webhook tercapai." }
}), ingestGoogleFormWebhook);

router.use(authenticate);
router.use((req, res, next) => requirePermission(req.method === "GET" ? "recruitment.view" : "recruitment.manage")(req, res, next));

// Overview stats
router.get("/stats", getOverviewStats);

// Job Postings
router.get("/jobs", getJobPostings);
router.get("/jobs/:id", getJobById);
router.post("/jobs", createJobPosting);
router.put("/jobs/:id", updateJobPosting);
router.delete("/jobs/:id", deleteJobPosting);

// Applicants
router.get("/applicants", getApplicants);
router.get("/applicants/:id", getApplicantById);
router.post("/applicants", createApplicant);
router.put("/applicants/:id", updateApplicant);
router.delete("/applicants/:id", deleteApplicant);

// Candidate Actions: Evaluation & One-Click Hire
router.post("/applicants/:id/evaluate", evaluateApplicant);
router.post("/applicants/:id/hire", requireSuperAdmin, hireApplicant);

module.exports = router;

