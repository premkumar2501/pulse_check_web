import { Router } from "express";
import { alertChannelController } from "../controllers/alertChannel.controller.js";
import { userAuth } from "../middleware/userAuth.js";

const router = Router();

router.use("/alert-channels", userAuth);
router.use("/monitors/:monitorId/alert-channels", userAuth);

router.put(
  "/monitors/:monitorId/alert-channels",
  alertChannelController.setForMonitor,
);
router.post("/alert-channels", alertChannelController.create);
router.get("/alert-channels", alertChannelController.list);
router.get("/alert-channels/:id/logs", alertChannelController.logs);
router.post("/alert-channels/:id/test", alertChannelController.test);
router.get("/alert-channels/:id", alertChannelController.detail);
router.patch("/alert-channels/:id", alertChannelController.update);
router.delete("/alert-channels/:id", alertChannelController.remove);

// New router
router.post("/create", alertChannelController.create);

export default router;
