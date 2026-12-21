import { Router } from "express";
import { monitorController } from "../controllers";
import { sslController } from "../controllers/index.js";
import { userAuth } from "../middleware/userAuth.js";

const router = Router();

router.use(userAuth);
router.post("/", monitorController.create);
router.get("/", monitorController.list);
router.get("/:id/ssl", sslController.detail);
router.post("/:id/ssl/check-now", sslController.check);
router.get("/:id", monitorController.detail);
router.patch("/:id", monitorController.update);
router.delete("/:id", monitorController.remove);
router.patch("/:id/pause", monitorController.pause);
router.patch("/:id/resume", monitorController.resume);

export default router;
