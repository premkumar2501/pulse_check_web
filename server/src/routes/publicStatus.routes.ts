import { Router } from "express";
import { publicStatusController } from "../controllers/publicStatus.controller.js";
import { publicStatusRateLimit } from "../middleware/publicStatusRateLimit.js";

const router = Router();

router.get("/:slug", publicStatusRateLimit, publicStatusController.get);

export default router;
