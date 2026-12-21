import { Router } from "express";
import { sslController } from "../controllers/index.js";
import { userAuth } from "../middleware/userAuth.js";

const router = Router();
router.use(userAuth);
router.get("/summary", sslController.summary);
router.get("/expiring", sslController.expiring);
export default router;
