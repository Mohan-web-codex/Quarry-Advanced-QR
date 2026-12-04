import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { AddressInfo } from "node:net";
import { createRateLimiter, SlidingWindowLimiter } from "./rate-limit.js";

test("SlidingWindowLimiter enforces limits and resets after window expires", () => {
  let now = 1_000_000;
  const limiter = new SlidingWindowLimiter(2, 60_000, () => now);

  assert.equal(limiter.consume("user:1").allowed, true);
  assert.equal(limiter.consume("user:1").remaining, 0);

  const blocked = limiter.consume("user:1");
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 60);

  now += 60_001;
  assert.equal(limiter.consume("user:1").allowed, true);
});

test("createRateLimiter returns HTTP 429 with Retry-After and retryAfterSeconds JSON", async () => {
  const testApp = express();
  testApp.post(
    "/unlock/:slug",
    createRateLimiter({
      name: "test-pin",
      limit: 2,
      windowMs: 15 * 60 * 1000,
      message: "Too many PIN attempts",
      keyFor: (req) => `${req.ip}:${req.params.slug}`,
    }),
    (_req, res) => {
      res.json({ ok: true });
    },
  );

  const server = testApp.listen(0);
  const port = (server.address() as AddressInfo).port;

  try {
    const r1 = await fetch(`http://127.0.0.1:${port}/unlock/demo`, { method: "POST" });
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get("ratelimit-limit"), "2");
    assert.equal(r1.headers.get("ratelimit-remaining"), "1");

    const r2 = await fetch(`http://127.0.0.1:${port}/unlock/demo`, { method: "POST" });
    assert.equal(r2.status, 200);

    const r3 = await fetch(`http://127.0.0.1:${port}/unlock/demo`, { method: "POST" });
    assert.equal(r3.status, 429);
    assert.ok(Number(r3.headers.get("retry-after")) >= 1);
    const body = (await r3.json()) as {
      error: { code: string; message: string };
      retryAfterSeconds: number;
    };
    assert.equal(body.error.code, "RATE_LIMITED");
    assert.equal(body.error.message, "Too many PIN attempts");
    assert.ok(body.retryAfterSeconds >= 1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
