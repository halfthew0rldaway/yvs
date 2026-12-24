const express = require("express");
const { authenticate, requirePermission } = require("../middleware/auth");
const wa = require("../controllers/whatsapp.controller");

const router = express.Router();
router.use(authenticate);

router.get("/status", requirePermission("crm.view"), wa.getStatus);
router.get("/logs", requirePermission("crm.view"), wa.listLogs);
router.post("/send", requirePermission("crm.view"), wa.sendManual);

module.exports = router;
