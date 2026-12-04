import { randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { hashForLookup } from "../lib/security.js";
import { deliverWebhook } from "../lib/webhooks.js";
import { requireOwner } from "../middleware/owner.js";
import { HttpError } from "../middleware/errors.js";

function isHttpUrl(value: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

const createKeySchema = z.object({
  name: z.string().trim().min(1, "Key name is required").max(80),
});

const createWebhookSchema = z.object({
  url: z
    .string()
    .trim()
    .url("Webhook URL must be valid")
    .refine(isHttpUrl, "Only http(s) URLs are allowed"),
  events: z
    .array(z.enum(["qr.scanned"]))
    .min(1)
    .max(5)
    .default(["qr.scanned"]),
});

const uuidParamSchema = z.string().uuid("Invalid resource ID");

function maskSecret(secret: string): string {
  return `${secret.slice(0, 10)}••••••`;
}

export const developerRouter = Router();
developerRouter.use(requireOwner);

developerRouter.get("/keys", async (req, res) => {
  const keys = await prisma.apiKey.findMany({
    where: { userId: req.owner!.userId, isActive: true },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      lastUsedAt: true,
      isActive: true,
      createdAt: true,
    },
  });
  res.json(keys);
});

developerRouter.post("/keys", async (req, res) => {
  const input = createKeySchema.parse(req.body);
  const rawKey = `qry_live_${randomBytes(24).toString("hex")}`;
  const keyPrefix = rawKey.slice(0, 13);
  const keyHash = hashForLookup(rawKey);

  const created = await prisma.apiKey.create({
    data: {
      userId: req.owner!.userId,
      name: input.name,
      keyPrefix,
      keyHash,
    },
  });

  res.status(201).json({
    id: created.id,
    name: created.name,
    keyPrefix: created.keyPrefix,
    key: rawKey,
    lastUsedAt: created.lastUsedAt,
    isActive: created.isActive,
    createdAt: created.createdAt,
  });
});

developerRouter.delete("/keys/:id", async (req, res) => {
  const id = uuidParamSchema.parse(req.params.id);
  const updated = await prisma.apiKey.updateMany({
    where: { id, userId: req.owner!.userId, isActive: true },
    data: { isActive: false },
  });
  if (updated.count !== 1) {
    throw new HttpError(404, "API key not found", "API_KEY_NOT_FOUND");
  }
  res.status(204).end();
});

developerRouter.get("/webhooks", async (req, res) => {
  const webhooks = await prisma.webhook.findMany({
    where: { userId: req.owner!.userId },
    orderBy: { createdAt: "desc" },
  });
  res.json(
    webhooks.map((wh) => ({
      id: wh.id,
      url: wh.url,
      secretPreview: maskSecret(wh.secret),
      events: wh.events,
      isActive: wh.isActive,
      createdAt: wh.createdAt,
    })),
  );
});

developerRouter.post("/webhooks", async (req, res) => {
  const input = createWebhookSchema.parse(req.body);
  const secret = `whsec_${randomBytes(24).toString("hex")}`;

  const created = await prisma.webhook.create({
    data: {
      userId: req.owner!.userId,
      url: input.url,
      secret,
      events: input.events,
    },
  });

  res.status(201).json({
    id: created.id,
    url: created.url,
    secret,
    secretPreview: maskSecret(secret),
    events: created.events,
    isActive: created.isActive,
    createdAt: created.createdAt,
  });
});

developerRouter.post("/webhooks/:id/test", async (req, res) => {
  const id = uuidParamSchema.parse(req.params.id);
  const webhook = await prisma.webhook.findFirst({
    where: { id, userId: req.owner!.userId },
    select: { url: true, secret: true },
  });
  if (!webhook) {
    throw new HttpError(404, "Webhook not found", "WEBHOOK_NOT_FOUND");
  }

  const delivery = await deliverWebhook(webhook, {
    event: "qr.scanned",
    qrId: "qr_test_webhook",
    slug: "test-webhook",
    os: "macos",
    city: "Bengaluru",
    scannedAt: new Date().toISOString(),
  });
  res.json(delivery);
});

developerRouter.delete("/webhooks/:id", async (req, res) => {
  const id = uuidParamSchema.parse(req.params.id);
  const deleted = await prisma.webhook.deleteMany({
    where: { id, userId: req.owner!.userId },
  });
  if (deleted.count !== 1) {
    throw new HttpError(404, "Webhook not found", "WEBHOOK_NOT_FOUND");
  }
  res.status(204).end();
});
