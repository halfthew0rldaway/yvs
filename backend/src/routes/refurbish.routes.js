const express = require("express");
const { authenticate, requirePermission } = require("../middleware/auth");
const refurbish = require("../controllers/refurbish.controller");

const router = express.Router();
router.use(authenticate);

router.get("/", requirePermission("inventory.view"), refurbish.listUnits);
router.post("/", requirePermission("inventory.manage"), refurbish.createUnit);
router.put("/:id", requirePermission("inventory.manage"), refurbish.updateUnit);
router.post("/:id/sell", requirePermission("invoices.manage"), refurbish.sellUnitToPos);

module.exports = router;
