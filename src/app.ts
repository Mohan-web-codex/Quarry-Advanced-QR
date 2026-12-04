import { randomUUID } from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { ZodError } from "zod";
import { config } from "./config.js";
import { logger } from "./logger.js";
import { qrsRouter } from "./routes/qrs.js";
import { uploadsRouter } from "./routes/uploads.js";
import { publicRouter } from "./routes/public.js";
import { upiRouter } from "./routes/upi.js";
import { healthRouter } from "./routes/health.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { foldersRouter } from "./routes/folders.js";
import { presetsRouter } from "./routes/presets.js";
import { resolveRouter } from "./routes/resolve.js";
import { developerRouter } from "./routes/developer.js";

const allowedOrigins = new Set(config.corsOrigins);
const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.has("*") || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed"));
  },
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Quarry-Manage-Token", "X-Quarry-Owner-Token"],
  maxAge: 600
};

const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 240, standardHeaders: "draft-7", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many requests" } } });
const publicLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: "draft-7", legacyHeaders: false, message: { error: { code: "RATE_LIMITED", message: "Too many public scans from this network" } } });

export const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors(corsOptions));
app.use((req, res, next) => {
  const requestId = req.header("x-request-id")?.slice(0, 100) || randomUUID();
  req.requestId = requestId;
  res.setHeader("x-request-id", requestId);
  const startedAt = Date.now();
  res.on("finish", () => logger.info({ requestId, method: req.method, path: req.path, status: res.statusCode, durationMs: Date.now() - startedAt }, "request"));
  next();
});
app.use(express.json({ limit: "1mb", strict: true }));

app.use("/health", healthRouter);
app.use("/api", apiLimiter);
app.use("/api/qrs", qrsRouter);
app.use("/api/v1/qrs", qrsRouter);
app.use("/api/folders", foldersRouter);
app.use("/api/presets", presetsRouter);
app.use("/api/v1/folders", foldersRouter);
app.use("/api/v1/presets", presetsRouter);
app.use("/api/resolve", resolveRouter);
app.use("/api/developer", developerRouter);
app.use("/api/v1/developer", developerRouter);
app.use("/api/v1/uploads", uploadsRouter);
app.use("/api/v1/upi", upiRouter);
app.use("/q", publicLimiter, publicRouter);
app.use(notFound);
app.use((error: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (error instanceof ZodError) {
    res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Request validation failed", issues: error.issues }, requestId: req.requestId });
    return;
  }
  next(error);
});
app.use(errorHandler);
