import { createHmac } from "node:crypto";
import { prisma } from "../db.js";
import { logger } from "../logger.js";
import { SlidingWindowLimiter } from "../middleware/rate-limit.js";

const webhookDailyLimiter = new SlidingWindowLimiter(100, 24 * 60 * 60 * 1000);

export type ScanWebhookPayload = {
  event: "qr.scanned";
  qrId: string;
  slug: string;
  os: string | null;
  city: string | null;
  scannedAt: string;
};

export type WebhookDeliveryResult = {
  delivered: boolean;
  statusCode: number | null;
  attempts: number;
  durationMs: number;
  error?: string;
};

export function signWebhookPayload(secret: string, rawBody: string): string {
  const digest = createHmac("sha256", secret).update(rawBody).digest("hex");
  return `sha256=${digest}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function deliverWebhook(
  webhook: { url: string; secret: string },
  payload: ScanWebhookPayload,
  options?: {
    timeoutMs?: number;
    maxRetries?: number;
    retryDelayMs?: number;
    fetchImpl?: typeof fetch;
  },
): Promise<WebhookDeliveryResult> {
  const timeoutMs = options?.timeoutMs ?? 5000;
  const maxRetries = options?.maxRetries ?? 2;
  const retryDelayMs = options?.retryDelayMs ?? 250;
  const fetchFn = options?.fetchImpl ?? fetch;

  const rawBody = JSON.stringify(payload);
  const signature = signWebhookPayload(webhook.secret, rawBody);
  const startedAt = Date.now();
  let lastStatus: number | null = null;
  let lastError: string | undefined;

  for (let attempt = 1; attempt <= 1 + maxRetries; attempt += 1) {
    try {
      const response = await fetchFn(webhook.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Quarry-Webhooks/1.0",
          "X-Quarry-Event": payload.event,
          "X-Quarry-Signature": signature,
        },
        body: rawBody,
        signal: AbortSignal.timeout(timeoutMs),
      });
      lastStatus = response.status;
      if (response.ok) {
        return {
          delivered: true,
          statusCode: response.status,
          attempts: attempt,
          durationMs: Date.now() - startedAt,
        };
      }
      lastError = `HTTP ${response.status}`;
      if (response.status < 500 && response.status !== 429) {
        break;
      }
    } catch (cause) {
      lastError = cause instanceof Error ? cause.message : "Webhook delivery failed";
    }

    if (attempt <= maxRetries && retryDelayMs > 0) {
      await sleep(retryDelayMs * attempt);
    }
  }

  return {
    delivered: false,
    statusCode: lastStatus,
    attempts: Math.min(1 + maxRetries, lastStatus !== null && lastStatus < 500 && lastStatus !== 429 ? 1 : 1 + maxRetries),
    durationMs: Date.now() - startedAt,
    error: lastError,
  };
}

export async function dispatchScanWebhooks(params: {
  userId: string | null;
  qrId: string;
  slug: string;
  os: string | null;
  city: string | null;
  scannedAt: Date;
}): Promise<void> {
  if (!params.userId) return;
  try {
    const webhooks = await prisma.webhook.findMany({
      where: {
        userId: params.userId,
        isActive: true,
        events: { has: "qr.scanned" },
      },
      select: { id: true, url: true, secret: true },
    });
    if (webhooks.length === 0) return;

    const payload: ScanWebhookPayload = {
      event: "qr.scanned",
      qrId: params.qrId,
      slug: params.slug,
      os: params.os,
      city: params.city,
      scannedAt: params.scannedAt.toISOString(),
    };

    const allowedWebhooks = webhooks.filter(() =>
      webhookDailyLimiter.tryAcquire(params.userId!),
    );
    if (allowedWebhooks.length < webhooks.length) {
      logger.warn(
        { userId: params.userId, qrId: params.qrId },
        "daily outgoing webhook dispatch limit (100/day) reached",
      );
    }
    if (allowedWebhooks.length === 0) return;

    const results = await Promise.allSettled(
      allowedWebhooks.map((webhook) => deliverWebhook(webhook, payload)),
    );
    for (let i = 0; i < results.length; i += 1) {
      const outcome = results[i];
      if (outcome.status === "fulfilled" && !outcome.value.delivered) {
        logger.warn(
          {
            webhookId: allowedWebhooks[i]?.id,
            qrId: params.qrId,
            statusCode: outcome.value.statusCode,
            attempts: outcome.value.attempts,
            error: outcome.value.error,
          },
          "webhook delivery failed",
        );
      }
    }
  } catch (error) {
    logger.warn({ error, qrId: params.qrId }, "failed to dispatch scan webhooks");
  }
}
