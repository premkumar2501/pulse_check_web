import { Router } from "express";
import { maintenanceWindowController } from "../controllers/maintenanceWindow.controller.js";
import { userAuth } from "../middleware/userAuth.js";

const router = Router();

router.use(userAuth);
router.post("/", maintenanceWindowController.create);
router.get("/", maintenanceWindowController.list);
router.post("/:id/end-now", maintenanceWindowController.endNow);
router.get("/:id", maintenanceWindowController.detail);
router.patch("/:id", maintenanceWindowController.update);
router.delete("/:id", maintenanceWindowController.remove);

export default router;
