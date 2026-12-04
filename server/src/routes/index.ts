import { Router } from "express";
import userRouter from "./user.route";
import authRouter from "./auth.route";
import monitorRouter from "./monitor.routes.js";

const router = Router();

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
];

routes.forEach((route) => {
  router.use(route.path, route.route);
});

export default router
