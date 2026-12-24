const express = require("express");
const { authenticate, requirePermission, requireSuperAdmin } = require("../middleware/auth");
const finance = require("../controllers/finance.controller");

const router = express.Router();
router.use(authenticate);

// 1. Tutup Kasir Harian (Shift Closing)
router.get("/shifts/active", requirePermission("invoices.view"), finance.getActiveShift);
router.get("/shifts", requirePermission("invoices.view"), finance.listShifts);
router.post("/shifts/open", requirePermission("invoices.manage"), finance.openShift);
router.post("/shifts/:id/close", requirePermission("invoices.manage"), finance.closeShift);

// 2. Pengeluaran Operasional (OpEx) & Laba Bersih
router.get("/expenses", requirePermission("invoices.report"), finance.listExpenses);
router.post("/expenses", requirePermission("invoices.manage"), finance.createExpense);
router.delete("/expenses/:id", requirePermission("invoices.report"), finance.deleteExpense);
router.get("/net-profit", requirePermission("invoices.report"), finance.getNetProfitSummary);

// 3. Payroll & Komisi Teknisi (Pimpinan / Super Admin)
router.get("/payroll", requirePermission("invoices.report"), finance.listPayroll);
router.post("/payroll/generate", requirePermission("invoices.report"), finance.generatePayroll);
router.put("/payroll/:id", requirePermission("invoices.report"), finance.updatePayroll);
router.post("/payroll/:id/pay", requireSuperAdmin, finance.payPayroll);

module.exports = router;
