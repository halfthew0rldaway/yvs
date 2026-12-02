const express = require("express");
const { authenticate, requirePermission } = require("../middleware/auth");
const {
    getAll,
    getById,
    create,
    update,
    remove
} = require("../controllers/sop.controller");

const router = express.Router();

router.use(authenticate);

router.get("/", requirePermission("sop.view"), getAll);
router.get("/:id", requirePermission("sop.view"), getById);
router.post("/", requirePermission("sop.manage"), create);
router.put("/:id", requirePermission("sop.manage"), update);
router.delete("/:id", requirePermission("sop.manage"), remove);

module.exports = router;

