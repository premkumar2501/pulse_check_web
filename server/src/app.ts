import express from "express";
import helmet from "helmet";
import cors from "cors";
import { errorHandler } from "./middleware/errorHandler";
import { HttpError } from "./utils/httpError";
import { env } from "./config/env.js";
import router from "./routes"

export const app = express();
app.use(helmet());

const apiCors = cors({
  origin: [...env.corsOrigins],
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Authorization", "Content-Type"],
  maxAge: 600,
});
const publicStatusCors = cors({
  origin: "*",
  methods: ["GET"],
  allowedHeaders: ["If-None-Match"],
  exposedHeaders: ["ETag", "Cache-Control", "Retry-After"],
  credentials: false,
  maxAge: 600,
});
app.use((req, res, next) => {
  if (
    req.path === "/api/public/status" ||
    req.path.startsWith("/api/public/status/")
  ) {
    publicStatusCors(req, res, next);
    return;
  }
  apiCors(req, res, next);
});

app.use(express.json({
    limit: "200kb"
}))
app.use("/api", router)
app.get("/health", (_req, res) => res.json({ ok: true }));
app.use((_req, _res, next) => next(new HttpError(404, "Route not found")))
app.use(errorHandler)
