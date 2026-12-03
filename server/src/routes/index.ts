import { Router } from "express";
import userRouter from "./user.route";
import authRouter from "./auth.route";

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
];

routes.forEach((route) => {
  router.use(route.path, route.route);
});
