import { Router } from "express";
import { z } from "zod";
import { findQrBySlug } from "../lib/qr-service.js";
import { resolveScheduledTarget } from "../lib/routing.js";
import { hasViewAccess } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";

export const resolveRouter = Router();

const resolveQuerySchema = z.object({
  at: z.coerce.date().optional(),
});

resolveRouter.get("/:slug", async (req, res) => {
  const { at } = resolveQuerySchema.parse(req.query);
  const qr = await findQrBySlug(String(req.params.slug));
  if (qr.kind !== "URL") throw new HttpError(404, "Only URL QRs can be resolved", "RESOLVE_URL_ONLY");
  if (qr.disabledAt) throw new HttpError(410, "This QR code has been disabled", "QR_DISABLED");
  if (qr.expiresAt && qr.expiresAt.getTime() <= Date.now()) {
    throw new HttpError(410, "This QR code has expired", "QR_EXPIRED");
  }
  if (!hasViewAccess(req, qr)) {
    throw new HttpError(401, "PIN unlock is required", "PIN_REQUIRED");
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
