const express = require("express");
const { body } = require("express-validator");
const validate = require("../middleware/validate");
const { authenticate, requirePermission } = require("../middleware/auth");
const { getAll, create, update, getById, getReport, saveCustomerSignature, saveAdminSignature, voidInvoice } = require("../controllers/invoice.controller");

const router = express.Router();

router.use(authenticate);

const invoiceValidation = [
    body().custom((value) => {
        const isRetail = value?.tipe_invoice === "retail" || (!value?.tiket_id && Array.isArray(value?.items));
        if (isRetail) {
            if (!Array.isArray(value?.items) || value.items.length === 0) {
                throw new Error("Minimal 1 item barang/jasa wajib ditambahkan untuk invoice retail");
            }
            return true;
        }
        if (!value?.tiket_id) {
            throw new Error("Tiket wajib dipilih");
        }
        if (value.biaya_jasa === undefined || value.biaya_jasa === "" || Number.isNaN(Number(value.biaya_jasa))) {
            throw new Error("Biaya jasa harus berupa angka");
        }
        return true;
    }),
];

router.get("/report", requirePermission("invoices.report"), getReport);
router.get("/", requirePermission("invoices.view"), getAll);
router.get("/:id", requirePermission("invoices.view"), getById);
router.post("/", requirePermission("invoices.manage"), invoiceValidation, validate, create);
router.put("/:id", requirePermission("invoices.manage"), update);
router.post("/:id/signature", requirePermission("invoices.manage"), saveCustomerSignature);
router.post("/:id/admin-signature", requirePermission("invoices.manage"), saveAdminSignature);
router.post("/:id/void", requirePermission("invoices.manage"), voidInvoice);

module.exports = router;
