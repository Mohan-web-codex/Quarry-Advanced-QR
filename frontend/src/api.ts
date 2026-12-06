export const API_BASE = (
  import.meta.env?.VITE_API_URL || "http://localhost:4000"
).replace(/\/$/, "");

const OWNER_TOKEN_KEY = "quarry-owner-token";
const MANAGE_TOKENS_KEY = "quarry-manage-tokens";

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
  dotStyle: "square" | "rounded" | "dot";
  cornerStyle: "locked";
  frameStyle: CtaTemplate;
  customCtaLabel: string;
  transparentBg?: boolean;
  imageMode?: "blend" | "form";
  pixelColor?: {
    veilOpacity: number;
    darkMultiplier: number;
  };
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

export type BioPageSummary = {
  pageTitle: string;
  bio: string | null;
  avatarUrl: string | null;
  themeColor: string;
  links: Array<{ id?: string; label: string; url: string }>;
};

export type AssetSummary = {
  filename: string;
  mimeType: string;
  bytes: number;
  sha256?: string | null;
};

export type DashboardQr = {
  id: string;
  slug: string;
  kind: string;
  title: string | null;
  publicUrl: string | null;
  styleConfig?: StylePresetConfig | null;
  createdAt: string;
  scanCount?: number;
  maxScans?: number | null;
  expiresAt?: string | null;
  disabled?: boolean;
  pinProtected?: boolean;
  defaultUrl?: string | null;
  text?: string | null;
  folderId: string | null;
  folder: Folder | null;
  bioPage?: BioPageSummary | null;
  asset?: AssetSummary | null;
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
  darkColor: "#14171f",
  lightColor: "#ffffff",
  dotStyle: "square",
  cornerStyle: "locked",
  frameStyle: "NONE",
  customCtaLabel: "",
  transparentBg: false,
  imageMode: "blend",
  pixelColor: { veilOpacity: 0.62, darkMultiplier: 0.28 },
  blend: { opacity: 0.22, scale: 1, offsetX: 0, offsetY: 0 },
};

const EXTENSION_MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

export function inferMediaMimeType(file: Pick<File, "name" | "type">): string {
  const rawType = (file.type || "").split(";")[0]?.trim().toLowerCase() || "";
  const dotIdx = file.name.lastIndexOf(".");
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : "";

  if (
    rawType &&
    rawType !== "application/octet-stream" &&
    rawType !== "binary/octet-stream" &&
    !((rawType === "application/zip" || rawType === "application/x-zip-compressed") &&
      ext === ".docx") &&
    !(rawType === "application/vnd.ms-office" && (ext === ".doc" || ext === ".docx"))
  ) {
    if (rawType === "image/jpg") return "image/jpeg";
    if (rawType === "application/x-msword" || rawType === "application/vnd.ms-word") {
      return "application/msword";
    }
    return rawType;
  }

  return EXTENSION_MIME_MAP[ext] || rawType || "application/octet-stream";
}

export function getOwnerToken(): string {
  const current = window.localStorage.getItem(OWNER_TOKEN_KEY);
  if (current) return current;
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll("-", "");
  window.localStorage.setItem(OWNER_TOKEN_KEY, token);
  return token;
}

export function saveManageToken(qrId: string, token: string): void {
  try {
    const raw = window.localStorage.getItem(MANAGE_TOKENS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[qrId] = token;
    window.localStorage.setItem(MANAGE_TOKENS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function getManageToken(qrId: string): string | undefined {
  try {
    const raw = window.localStorage.getItem(MANAGE_TOKENS_KEY);
    if (!raw) return undefined;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[qrId];
  } catch {
    return undefined;
  }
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
