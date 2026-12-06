import { Router } from "express";
import { incidentController } from "../controllers/incident.controller.js";
import { userAuth } from "../middleware/userAuth.js";

const router = Router();

router.get("/incidents/summary", userAuth, incidentController.summary);
router.get("/incidents", userAuth, incidentController.list);
router.get(
  "/monitors/:monitorId/incidents",
  userAuth,
  incidentController.listForMonitor,
);
router.get("/incidents/:id", userAuth, incidentController.detail);
router.patch(
  "/incidents/:id/acknowledge",
  userAuth,
  incidentController.acknowledge,
);
router.post("/incidents/:id/notes", userAuth, incidentController.addNote);

export default router;
