import { Router } from "express";
import { monitorStatsController } from "../controllers/monitorStats.controller.js";
import { userAuth } from "../middleware/userAuth.js";

const router = Router();

router.get("/summary", userAuth, monitorStatsController.summary);
router.get("/sparklines", userAuth, monitorStatsController.sparklines);
router.get("/:id/checks", userAuth, monitorStatsController.checks);
router.get("/:id/stats", userAuth, monitorStatsController.stats);
router.post("/:id/check-now", userAuth, monitorStatsController.checkNow);

export default router;
