import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.js";

const router = Router();

router.get("/admin/check", authenticate, authorize("ADMIN"), (_req, res) => {
  res.json({ status: "ok", role: "ADMIN" });
});

export default router;
