import { Router } from "express";
import { authenticate } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { login, me, signup } from "./auth.controller.js";
import { loginSchema, signupSchema } from "./auth.helpers.js";

const router = Router();

router.post("/signup", validateBody(signupSchema), signup);
router.post("/login", validateBody(loginSchema), login);
router.get("/me", authenticate, me);

export default router; 
