export const API_BASE = (
  import.meta.env.VITE_API_URL || "http://localhost:4000"
).replace(/\/$/, "");

const OWNER_TOKEN_KEY = "quarry-owner-token";

export type CtaTemplate =
  | "NONE"
  | "SCAN_ME"
  | "OPEN_MENU"
  | "OPEN_FORM"
  | "PAY_HERE"
  | "CUSTOM";

export const ctaLabels: Record<Exclude<CtaTemplate, "CUSTOM">, string> = {
  NONE: "",
  SCAN_ME: "Scan Me",
  OPEN_MENU: "Open Menu",
  OPEN_FORM: "Open Form",
  PAY_HERE: "Pay Here",
};

export function ctaLabelFor(template: CtaTemplate, customLabel: string): string {
  return template === "CUSTOM" ? customLabel.trim() : ctaLabels[template];
}

export type StylePresetConfig = {
  darkColor: string;
  lightColor: string;
  dotStyle: "square" | "dot";
  cornerStyle: "locked";
  frameStyle: CtaTemplate;
  customCtaLabel: string;
  blend: { opacity: number; scale: number; offsetX: number; offsetY: number };
};

export type StylePreset = {
  id: string;
  name: string;
  config: StylePresetConfig;
  createdAt?: string;
};

export type ScheduleRule = {
  id: string;
  startTime: string;
  endTime: string;
  days: number[];
  targetUrl: string;
};

export type RoutingRules = {
  timezone: string;
  rules: ScheduleRule[];
};

export type Folder = {
  id: string;
  name: string;
  color: string;
  qrCount?: number;
};

export type DashboardQr = {
  id: string;
  slug: string;
  kind: string;
  title: string | null;
  publicUrl: string | null;
  createdAt: string;
  scanCount?: number;
  maxScans?: number | null;
  expiresAt?: string | null;
  disabled?: boolean;
  pinProtected?: boolean;
  defaultUrl?: string | null;
  folderId: string | null;
  folder: Folder | null;
  routingRules: RoutingRules | null;
};

export type ResolveResult = {
  slug: string;
  targetUrl: string;
  defaultUrl: string;
  matchedRuleId: string | null;
  timezone: string | null;
  matchedAt: string;
};

export const defaultStyleConfig: StylePresetConfig = {
  darkColor: "#101010",
  lightColor: "#ffffff",
  dotStyle: "square",
  cornerStyle: "locked",
  frameStyle: "NONE",
  customCtaLabel: "",
  blend: { opacity: 0.22, scale: 1, offsetX: 0, offsetY: 0 },
};

export function getOwnerToken(): string {
  const current = window.localStorage.getItem(OWNER_TOKEN_KEY);
  if (current) return current;
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll("-", "");
  window.localStorage.setItem(OWNER_TOKEN_KEY, token);
  return token;
}

export function formatRateLimitMessage(
  status: number,
  data: { error?: { message?: string }; retryAfterSeconds?: number },
  fallback = "The API did not accept this request.",
): string {
  if (status === 429) {
    const base = data?.error?.message || "Too many requests.";
    if (typeof data?.retryAfterSeconds === "number" && data.retryAfterSeconds > 0) {
      return base.includes(`${data.retryAfterSeconds}`)
        ? base
        : `${base} (retry in ${data.retryAfterSeconds}s)`;
    }
    return base;
  }
  return data?.error?.message || fallback;
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Quarry-Owner-Token": getOwnerToken(),
      ...(init?.headers || {}),
    },
  });
  if (response.status === 204) {
    return undefined as T;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(formatRateLimitMessage(response.status, data));
  }
  return data as T;
}
