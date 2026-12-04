import { Router } from "express";
import { hasViewAccess } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { accessTokenFor, buildViewerManifest, consumeScan, findQrBySlug } from "../lib/qr-service.js";
import { verifySecret, bearerToken } from "../lib/security.js";
import { unlockSchema } from "../lib/validation.js";
import { config } from "../config.js";
import { readLocalObject } from "../storage/storage.js";
import { resolveScheduledUrl } from "../lib/routing.js";
import { dispatchScanWebhooks } from "../lib/webhooks.js";
import { pinUnlockLimiter } from "./resolve.js";

export const publicRouter = Router();

function assertHostedQr(qr: { kind: string; disabledAt: Date | null; expiresAt: Date | null }): void {
  if (qr.kind === "UPI") throw new HttpError(404, "Direct UPI QRs are not hosted redirect links", "UPI_NOT_HOSTED");
  if (qr.disabledAt) throw new HttpError(410, "This QR code has been disabled", "QR_DISABLED");
  if (qr.expiresAt && qr.expiresAt.getTime() <= Date.now()) throw new HttpError(410, "This QR code has expired", "QR_EXPIRED");
}

function viewTokenFrom(req: Parameters<typeof hasViewAccess>[0]): string | undefined {
  return bearerToken(req.header("authorization")) ?? (typeof req.query.access === "string" ? req.query.access : undefined);
}

publicRouter.get("/:slug", async (req, res) => {
  const qr = await findQrBySlug(req.params.slug);
  assertHostedQr(qr);
  if (!hasViewAccess(req, qr)) throw new HttpError(401, "PIN unlock is required", "PIN_REQUIRED");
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
  if (qr.kind === "URL" && req.query.format !== "json" && req.accepts(["html", "json"]) !== "json") {
    const { url } = JSON.parse(qr.payload) as { url: string };
    res.redirect(302, resolveScheduledUrl(url, qr.routingRules));
    return;
  }
  res.json(await buildViewerManifest(qr, viewTokenFrom(req)));
});

publicRouter.post("/:slug/unlock", pinUnlockLimiter, async (req, res) => {
  const qr = await findQrBySlug(String(req.params.slug));
  assertHostedQr(qr);
  if (!qr.pinHash) return res.json({ accessToken: accessTokenFor(qr), expiresIn: config.VIEW_TOKEN_TTL_SECONDS });
  const { pin } = unlockSchema.parse(req.body);
  if (!(await verifySecret(pin, qr.pinHash))) throw new HttpError(403, "PIN is invalid", "PIN_INVALID");
  const accessToken = accessTokenFor(qr);
  res.json({ accessToken, expiresIn: config.VIEW_TOKEN_TTL_SECONDS });
});

publicRouter.get("/:slug/content", async (req, res) => {
  const qr = await findQrBySlug(req.params.slug);
  assertHostedQr(qr);
  if (!hasViewAccess(req, qr)) throw new HttpError(401, "PIN unlock is required", "PIN_REQUIRED");
  if (!qr.asset) throw new HttpError(404, "Media asset not found", "MEDIA_ASSET_NOT_FOUND");
  if (config.STORAGE_DRIVER !== "local") throw new HttpError(404, "Use the signed asset URL from the viewer manifest", "SIGNED_ASSET_REQUIRED");

  const body = await readLocalObject(qr.asset.storageKey);
  res.setHeader("Content-Type", qr.asset.mimeType);
  res.setHeader("Content-Length", String(body.length));
  res.setHeader("Content-Disposition", `inline; filename="${qr.asset.originalName.replace(/"/g, "")}"`);
  res.send(body);
});
