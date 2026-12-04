import { Router } from "express";
import { z } from "zod";
import { accessTokenFor, consumeScan, findQrBySlug } from "../lib/qr-service.js";
import { resolveScheduledTarget } from "../lib/routing.js";
import { verifySecret } from "../lib/security.js";
import { unlockSchema } from "../lib/validation.js";
import { dispatchScanWebhooks } from "../lib/webhooks.js";
import { config } from "../config.js";
import { hasViewAccess } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { createRateLimiter } from "../middleware/rate-limit.js";

export const resolveRouter = Router();

export const pinUnlockLimiter = createRateLimiter({
  name: "pin-unlock",
  limit: 5,
  windowMs: 15 * 60 * 1000,
  message: "Too many PIN unlock attempts. Please wait 15 minutes before retrying.",
  keyFor: (req) => `${req.ip || "unknown"}:${String(req.params.slug || "").toLowerCase()}`,
});

const resolveQuerySchema = z.object({
  at: z.coerce.date().optional(),
  preview: z.enum(["true", "1", "false", "0"]).optional(),
});

resolveRouter.get("/:slug", async (req, res) => {
  const { at, preview } = resolveQuerySchema.parse(req.query);
  const qr = await findQrBySlug(String(req.params.slug));
  if (qr.kind !== "URL") throw new HttpError(404, "Only URL QRs can be resolved", "RESOLVE_URL_ONLY");
  if (qr.disabledAt) throw new HttpError(410, "This QR code has been disabled", "QR_DISABLED");
  if (qr.expiresAt && qr.expiresAt.getTime() <= Date.now()) {
    throw new HttpError(410, "This QR code has expired", "QR_EXPIRED");
  }
  if (!hasViewAccess(req, qr)) {
    throw new HttpError(401, "PIN unlock is required", "PIN_REQUIRED");
  }

  const isPreview = preview === "true" || preview === "1";
  if (!isPreview) {
    const scanMeta = await consumeScan(qr, req);
    if (scanMeta.logged) {
      void dispatchScanWebhooks({
        userId: qr.userId,
        qrId: qr.id,
        slug: qr.slug,
        os: scanMeta.os,
        city: scanMeta.city,
        scannedAt: scanMeta.scannedAt,
      });
    }
  }

  const payload = JSON.parse(qr.payload) as { url: string };
  const evaluatedAt = at ?? new Date();
  const resolved = resolveScheduledTarget(payload.url, qr.routingRules, evaluatedAt);
  res.json({
    slug: qr.slug,
    targetUrl: resolved.targetUrl,
    defaultUrl: payload.url,
    matchedRuleId: resolved.matchedRuleId,
    timezone: resolved.timezone,
    matchedAt: evaluatedAt.toISOString(),
  });
});

resolveRouter.post("/:slug/unlock", pinUnlockLimiter, async (req, res) => {
  const qr = await findQrBySlug(String(req.params.slug));
  if (qr.kind === "UPI") throw new HttpError(404, "Direct UPI QRs are not hosted redirect links", "UPI_NOT_HOSTED");
  if (qr.disabledAt) throw new HttpError(410, "This QR code has been disabled", "QR_DISABLED");
  if (qr.expiresAt && qr.expiresAt.getTime() <= Date.now()) {
    throw new HttpError(410, "This QR code has expired", "QR_EXPIRED");
  }
  if (!qr.pinHash) {
    res.json({ accessToken: accessTokenFor(qr), expiresIn: config.VIEW_TOKEN_TTL_SECONDS });
    return;
  }
  const { pin } = unlockSchema.parse(req.body);
  if (!(await verifySecret(pin, qr.pinHash))) {
    throw new HttpError(403, "PIN is invalid", "PIN_INVALID");
  }
  const accessToken = accessTokenFor(qr);
  res.json({ accessToken, expiresIn: config.VIEW_TOKEN_TTL_SECONDS });
});
