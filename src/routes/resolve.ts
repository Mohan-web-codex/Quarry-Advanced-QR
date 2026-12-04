import { Router } from "express";
import { z } from "zod";
import { consumeScan, findQrBySlug } from "../lib/qr-service.js";
import { resolveScheduledTarget } from "../lib/routing.js";
import { dispatchScanWebhooks } from "../lib/webhooks.js";
import { hasViewAccess } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";

export const resolveRouter = Router();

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
    void dispatchScanWebhooks({
      userId: qr.userId,
      qrId: qr.id,
      slug: qr.slug,
      ...scanMeta,
    });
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
