import assert from "node:assert/strict";
import test from "node:test";
import { resolveScheduledTarget, resolveScheduledUrl } from "./routing.js";

const sampleRules = {
  timezone: "Asia/Kolkata",
  rules: [
    {
      id: "morning-menu",
      startTime: "06:00",
      endTime: "11:00",
      days: [1, 2, 3, 4, 5],
      targetUrl: "https://example.com/breakfast",
    },
    {
      id: "night-owl",
      startTime: "22:00",
      endTime: "06:00",
      days: [5],
      targetUrl: "https://example.com/late-friday",
    },
  ],
};

test("resolveScheduledTarget matches an active weekday window in the configured timezone", () => {
  // Monday 09:00 IST = 03:30 UTC on 2026-12-07
  const resolved = resolveScheduledTarget(
    "https://example.com/default",
    sampleRules,
    new Date("2026-12-07T03:30:00.000Z"),
  );
  assert.equal(resolved.targetUrl, "https://example.com/breakfast");
  assert.equal(resolved.matchedRuleId, "morning-menu");
  assert.equal(resolved.timezone, "Asia/Kolkata");
});

test("resolveScheduledUrl falls back to default URL outside active windows", () => {
  // Monday 15:00 IST = 09:30 UTC on 2026-12-07
  const resolved = resolveScheduledUrl(
    "https://example.com/default",
    sampleRules,
    new Date("2026-12-07T09:30:00.000Z"),
  );
  assert.equal(resolved, "https://example.com/default");
});

test("resolveScheduledUrl handles overnight windows crossing midnight into the next morning", () => {
  // Saturday 02:30 IST = Friday 21:00 UTC on 2026-12-11
  const resolved = resolveScheduledUrl(
    "https://example.com/default",
    sampleRules,
    new Date("2026-12-11T21:00:00.000Z"),
  );
  assert.equal(resolved, "https://example.com/late-friday");
});
