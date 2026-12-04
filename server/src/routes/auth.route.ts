import { Router } from "express";
import { authController } from "../controllers";
import { authValidate } from "../validators";
import { validateRequest } from "../middleware/validateRequest";

const router = Router();

router.post(
  "/register",
  validateRequest(authValidate.createUser),
  authController.register,
);
router.post(
  "/login",
  validateRequest(authValidate.loginUser),
  authController.login,
);
router.post(
  "/verify-email",
  validateRequest(authValidate.verifyEmail),
  authController.verifyEmail,
);
router.post(
  "/resend-otp",
  validateRequest(authValidate.emailOnly),
  authController.resendOtp,
);
router.post(
  "/forgot-password",
  validateRequest(authValidate.forgotPassword),
  authController.forgotPassword,
);
router.post(
  "/reset-password",
  validateRequest(authValidate.resetPassword),
  authController.resetPassword,
);
router.post(
  "/refresh",
  validateRequest(authValidate.refreshToken),
  authController.refresh,
);
router.post(
  "/refresh-token",
  validateRequest(authValidate.refreshToken),
  authController.refresh,
);
router.post("/logout", authController.logout);
router.get("/me", authController.me);

export default router;
