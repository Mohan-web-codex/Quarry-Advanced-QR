import assert from "node:assert/strict";
import test from "node:test";
import { deliverWebhook, signWebhookPayload } from "./webhooks.js";

test("signWebhookPayload generates deterministic sha256 HMAC signatures", () => {
  const sig = signWebhookPayload("whsec_test_secret", '{"event":"qr.scanned"}');
  assert.match(sig, /^sha256=[0-9a-f]{64}$/);
  assert.equal(
    sig,
    signWebhookPayload("whsec_test_secret", '{"event":"qr.scanned"}'),
  );
});

test("deliverWebhook retries up to 2 times on 5xx responses and sends X-Quarry-Signature", async () => {
  let calls = 0;
  let capturedSignature = "";
  const result = await deliverWebhook(
    { url: "https://example.com/hook", secret: "whsec_test_secret" },
    {
      event: "qr.scanned",
      qrId: "qr_123",
      slug: "demo-slug",
      os: "ios",
      city: "Bengaluru",
      scannedAt: "2026-12-04T08:00:00.000Z",
    },
    {
      retryDelayMs: 1,
      fetchImpl: async (_url, init) => {
        calls += 1;
        capturedSignature = String(
          (init?.headers as Record<string, string>)["X-Quarry-Signature"] || "",
        );
        if (calls < 3) {
          return new Response("upstream error", { status: 502 });
        }
        return new Response("ok", { status: 200 });
      },
    },
  );

  assert.equal(result.delivered, true);
  assert.equal(result.attempts, 3);
  assert.equal(result.statusCode, 200);
  assert.match(capturedSignature, /^sha256=[0-9a-f]{64}$/);
});

test("deliverWebhook stops after 1 initial attempt + 2 retries on persistent failure", async () => {
  let calls = 0;
  const result = await deliverWebhook(
    { url: "https://example.com/down", secret: "whsec_test_secret" },
    {
      event: "qr.scanned",
      qrId: "qr_123",
      slug: "demo-slug",
      os: null,
      city: null,
      scannedAt: "2026-12-04T08:00:00.000Z",
    },
    {
      retryDelayMs: 1,
      fetchImpl: async () => {
        calls += 1;
        return new Response("unavailable", { status: 503 });
      },
    },
  );

  assert.equal(result.delivered, false);
  assert.equal(calls, 3);
  assert.equal(result.attempts, 3);
  assert.equal(result.statusCode, 503);
});
