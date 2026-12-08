import { Router } from "express";
import userRouter from "./user.route";
import authRouter from "./auth.route";
import monitorRouter from "./monitor.routes.js";
import monitorStatsRouter from "./monitorStats.routes.js";
import incidentRouter from "./incident.routes.js";
import alertChannelRouter from "./alertChannel.routes.js";
import statusPageRouter from "./statusPage.routes.js";
import publicStatusRouter from "./publicStatus.routes.js";
import maintenanceWindowRouter from "./maintenanceWindow.routes.js";

const router = Router();

router.use(incidentRouter);
router.use(alertChannelRouter);
router.use("/status-pages", statusPageRouter);
router.use("/public/status", publicStatusRouter);
router.use("/maintenance-windows", maintenanceWindowRouter);
router.use("/monitors", monitorStatsRouter);

const routes = [
  {
    path: "/auth",
    route: authRouter,
  },
  {
    path: "/user",
    route: userRouter,
  },
  {
    path: "/monitors",
    route: monitorRouter,
  },
  {
    path: "/alert-channel",
    route: alertChannelRouter
  }
];

routes.forEach((route) => {
  router.use(route.path, route.route);
});

export default router
