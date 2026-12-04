import type { Request, RequestHandler, Response } from "express";

export type RateLimitConsumeResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
};

/**
 * In-memory sliding-window rate limiter. Stores timestamp buckets per key and
 * prunes expired entries opportunistically so memory stays bounded.
 */
export class SlidingWindowLimiter {
  private readonly buckets = new Map<string, number[]>();
  private lastPruneAt = 0;

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly nowFn: () => number = () => Date.now(),
  ) {}

  consume(key: string): RateLimitConsumeResult {
    const now = this.nowFn();
    const cutoff = now - this.windowMs;
    this.pruneIfNeeded(now, cutoff);

    const existing = this.buckets.get(key) ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= this.limit) {
      this.buckets.set(key, active);
      const oldest = active[0] ?? now;
      const resetAtMs = oldest + this.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - now) / 1000));
      return {
        allowed: false,
        limit: this.limit,
        remaining: 0,
        resetAtMs,
        retryAfterSeconds,
      };
    }

    active.push(now);
    this.buckets.set(key, active);
    const resetAtMs = (active[0] ?? now) + this.windowMs;
    return {
      allowed: true,
      limit: this.limit,
      remaining: Math.max(0, this.limit - active.length),
      resetAtMs,
      retryAfterSeconds: 0,
    };
  }

  /**
   * Checks and records an event without rejecting callers when false, used for
   * silent deduplication (e.g. scan analytics writes).
   */
  tryAcquire(key: string): boolean {
    return this.consume(key).allowed;
  }

  clear(): void {
    this.buckets.clear();
  }

  private pruneIfNeeded(now: number, defaultCutoff: number): void {
    if (now - this.lastPruneAt < Math.min(this.windowMs, 60_000)) return;
    this.lastPruneAt = now;
    for (const [key, timestamps] of this.buckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > defaultCutoff);
      if (fresh.length === 0) {
        this.buckets.delete(key);
      } else {
        this.buckets.set(key, fresh);
      }
    }
  }
}

export type RateLimitRule = {
  name: string;
  limit: number;
  windowMs: number;
  message?: string;
  keyFor: (req: Request) => string | null | Promise<string | null>;
};

function applyRateLimitHeaders(
  res: Response,
  result: RateLimitConsumeResult,
): void {
  const resetSeconds = Math.max(
    1,
    Math.ceil((result.resetAtMs - Date.now()) / 1000),
  );
  res.setHeader("RateLimit-Limit", String(result.limit));
  res.setHeader("RateLimit-Remaining", String(result.remaining));
  res.setHeader("RateLimit-Reset", String(resetSeconds));
  if (!result.allowed) {
    res.setHeader("Retry-After", String(result.retryAfterSeconds));
  }
}

export function createRateLimiter(
  ruleOrRules: RateLimitRule | RateLimitRule[],
): RequestHandler {
  const rules = Array.isArray(ruleOrRules) ? ruleOrRules : [ruleOrRules];
  const pairs = rules.map((rule) => ({
    rule,
    limiter: new SlidingWindowLimiter(rule.limit, rule.windowMs),
  }));

  return async (req, res, next) => {
    try {
      let tightest: RateLimitConsumeResult | null = null;

      for (const { rule, limiter } of pairs) {
        const key = await rule.keyFor(req);
        if (!key) continue;

        const result = limiter.consume(`${rule.name}:${key}`);
        if (!result.allowed) {
          applyRateLimitHeaders(res, result);
          res.status(429).json({
            error: {
              code: "RATE_LIMITED",
              message:
                rule.message ||
                `Rate limit exceeded. Try again in ${result.retryAfterSeconds}s.`,
            },
            retryAfterSeconds: result.retryAfterSeconds,
          });
          return;
        }
        if (!tightest || result.remaining < tightest.remaining) {
          tightest = result;
        }
      }

      if (tightest) {
        applyRateLimitHeaders(res, tightest);
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
