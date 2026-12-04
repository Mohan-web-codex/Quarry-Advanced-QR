import { z } from "zod";

const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function isHttpUrl(value: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export const redirectRuleSchema = z.object({
  id: z.string().trim().min(1).max(40).optional(),
  startTime: z.string().regex(timePattern, "startTime must use HH:MM"),
  endTime: z.string().regex(timePattern, "endTime must use HH:MM"),
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  targetUrl: z
    .string()
    .url()
    .refine(isHttpUrl, "Only http(s) URLs are allowed"),
});

export const routingRulesSchema = z.object({
  timezone: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine((value) => isValidTimezone(value), "timezone must be an IANA timezone"),
  rules: z.array(redirectRuleSchema).max(20),
});

export type RoutingRules = z.infer<typeof routingRulesSchema>;

function isValidTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

function minutesFor(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function localParts(date: Date, timezone: string): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const days: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    day: days[values.weekday] ?? 0,
    minutes: (Number(values.hour) % 24) * 60 + Number(values.minute),
  };
}

function matchesWindow(rule: RoutingRules["rules"][number], current: { day: number; minutes: number }): boolean {
  const start = minutesFor(rule.startTime);
  const end = minutesFor(rule.endTime);
  if (start === end) return rule.days.includes(current.day);
  if (start < end) {
    return rule.days.includes(current.day) && current.minutes >= start && current.minutes < end;
  }
  const previousDay = (current.day + 6) % 7;
  return (
    (rule.days.includes(current.day) && current.minutes >= start) ||
    (rule.days.includes(previousDay) && current.minutes < end)
  );
}

export function resolveScheduledTarget(
  defaultUrl: string,
  routingRules: unknown,
  now = new Date(),
): { targetUrl: string; matchedRuleId: string | null; timezone: string | null } {
  if (!routingRules) return { targetUrl: defaultUrl, matchedRuleId: null, timezone: null };
  const parsed = routingRulesSchema.safeParse(routingRules);
  if (!parsed.success || parsed.data.rules.length === 0) {
    return { targetUrl: defaultUrl, matchedRuleId: null, timezone: parsed.success ? parsed.data.timezone : null };
  }
  const current = localParts(now, parsed.data.timezone);
  const matched = parsed.data.rules.find((rule) => matchesWindow(rule, current));
  return {
    targetUrl: matched?.targetUrl ?? defaultUrl,
    matchedRuleId: matched?.id ?? null,
    timezone: parsed.data.timezone,
  };
}

export function resolveScheduledUrl(defaultUrl: string, routingRules: unknown, now = new Date()): string {
  return resolveScheduledTarget(defaultUrl, routingRules, now).targetUrl;
}
