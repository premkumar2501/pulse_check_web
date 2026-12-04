import express from "express";
import helmet from "helmet";
import cors from "cors";
import { errorHandler } from "./middleware/errorHandler";
import { HttpError } from "./utils/httpError";
import router from "./routes"

export const app = express();
app.use(helmet());

app.use(cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    maxAge: 600
}))

app.use(express.json({
    limit: "200kp"
}))
app.use("/api", router)
app.use((_req, _res, next) => next(new HttpError(404, "Route not found")))
app.use(errorHandler)
app.get("/health", (_req, res) => res.json({ ok: true }));
