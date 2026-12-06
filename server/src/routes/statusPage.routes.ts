import { Router } from "express";
import { statusPageController } from "../controllers/statusPage.controller.js";
import { userAuth } from "../middleware/userAuth.js";

const router = Router();

router.use(userAuth);
router.post("/", statusPageController.create);
router.get("/", statusPageController.list);
router.get("/slug-available", statusPageController.slugAvailable);
router.get("/:id", statusPageController.detail);
router.patch("/:id", statusPageController.update);
router.delete("/:id", statusPageController.remove);

export default router;
