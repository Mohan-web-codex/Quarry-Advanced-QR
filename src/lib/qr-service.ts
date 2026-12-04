import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { config } from "../config.js";
import { createDownloadPlan } from "../storage/storage.js";
import { createViewToken, hashIp, verifyViewToken } from "./security.js";
import { HttpError } from "../middleware/errors.js";
import { resolveScheduledUrl } from "./routing.js";
import { SlidingWindowLimiter } from "../middleware/rate-limit.js";

const scanDedupeLimiter = new SlidingWindowLimiter(1, 60 * 1000);

type QrCode = Prisma.QrCodeGetPayload<{
  select: {
    id: true;
    slug: true;
    kind: true;
    title: true;
    payload: true;
    userId: true;
    routingRules: true;
    manageTokenHash: true;
    pinHash: true;
    expiresAt: true;
    maxScans: true;
    scanCount: true;
    disabledAt: true;
    createdAt: true;
    updatedAt: true;
  };
}>;
type QrWithAsset = Prisma.QrCodeGetPayload<{
  include: { asset: true; bioPage: true };
}>;

export function publicUrl(slug: string): string {
  return `${config.viewerBaseUrl}/q/${slug}`;
}

export function qrText(qr: QrCode): string {
  if (qr.kind === "UPI") return JSON.parse(qr.payload).upiPayload as string;
  return publicUrl(qr.slug);
}

export async function findQrBySlug(slug: string): Promise<QrWithAsset> {
  const qr = await prisma.qrCode.findUnique({
    where: { slug },
    include: { asset: true, bioPage: true },
  });
  if (!qr) throw new HttpError(404, "QR code not found", "QR_NOT_FOUND");
  return qr;
}

export async function consumeScan(
  qr: QrCode,
  req: Request,
): Promise<{ logged: boolean; os: string | null; city: string | null; scannedAt: Date }> {
  if (qr.disabledAt)
    throw new HttpError(410, "This QR code has been disabled", "QR_DISABLED");
  if (qr.expiresAt && qr.expiresAt.getTime() <= Date.now())
    throw new HttpError(410, "This QR code has expired", "QR_EXPIRED");
  if (qr.maxScans !== null && qr.scanCount >= qr.maxScans) {
    throw new HttpError(
      410,
      "This QR code has reached its scan limit",
      "SCAN_LIMIT_REACHED",
    );
  }

  const os = detectPlatform(req.get("user-agent"));
  const city = detectCity(req);
  const ipHash = hashIp(req.ip);
  const dedupeKey = `${qr.id}:${ipHash ?? req.ip ?? "unknown"}`;

  if (!scanDedupeLimiter.tryAcquire(dedupeKey)) {
    return { logged: false, os, city, scannedAt: new Date() };
  }

  if (qr.maxScans !== null) {
    const result = await prisma.qrCode.updateMany({
      where: { id: qr.id, scanCount: { lt: qr.maxScans }, disabledAt: null },
      data: { scanCount: { increment: 1 } },
    });
    if (result.count !== 1)
      throw new HttpError(
        410,
        "This QR code has reached its scan limit",
        "SCAN_LIMIT_REACHED",
      );
  } else {
    await prisma.qrCode.update({
      where: { id: qr.id },
      data: { scanCount: { increment: 1 } },
    });
  }

  const event = await prisma.scanEvent.create({
    data: {
      qrId: qr.id,
      ipHash,
      userAgent: req.get("user-agent")?.slice(0, 512),
      platform: os,
      city,
    },
  });
  return { logged: true, os, city, scannedAt: event.scannedAt };
}

function detectCity(req: Request): string | null {
  const raw =
    req.header("x-vercel-ip-city") ||
    req.header("cf-ipcity") ||
    req.header("x-geo-city");
  if (!raw) return null;
  try {
    return decodeURIComponent(raw).trim().slice(0, 120) || null;
  } catch {
    return raw.trim().slice(0, 120) || null;
  }
}

function detectPlatform(userAgent: string | undefined): string | null {
  if (!userAgent) return null;
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
  if (/android/i.test(userAgent)) return "android";
  if (/windows/i.test(userAgent)) return "windows";
  if (/macintosh|mac os/i.test(userAgent)) return "macos";
  if (/linux/i.test(userAgent)) return "linux";
  return "other";
}

export async function buildViewerManifest(
  qr: QrWithAsset,
  accessToken?: string,
): Promise<Record<string, unknown>> {
  const payload = JSON.parse(qr.payload) as Record<string, string>;
  const base = {
    id: qr.id,
    slug: qr.slug,
    kind: qr.kind,
    title: qr.title,
    scanCount: qr.scanCount,
    expiresAt: qr.expiresAt,
    remainingScans:
      qr.maxScans === null ? null : Math.max(qr.maxScans - qr.scanCount, 0),
    privacy: {
      pinProtected: Boolean(qr.pinHash),
      maxScans: qr.maxScans,
      expiresAt: qr.expiresAt,
    },
    publicUrl: publicUrl(qr.slug),
  };

  if (qr.kind === "TEXT") return { ...base, text: payload.text };
  if (qr.kind === "URL") return { ...base, url: resolveScheduledUrl(payload.url, qr.routingRules) };
  if (qr.kind === "UPI") return { ...base, upiPayload: payload.upiPayload };
  if (qr.kind === "BIO") {
    if (!qr.bioPage)
      throw new HttpError(500, "Bio page is missing", "BIO_PAGE_MISSING");
    return {
      ...base,
      bio: {
        pageTitle: qr.bioPage.pageTitle,
        bio: qr.bioPage.bio,
        avatarUrl: qr.bioPage.avatarUrl,
        themeColor: qr.bioPage.themeColor,
        links: qr.bioPage.links,
      },
    };
  }
  if (!qr.asset)
    throw new HttpError(500, "Media asset is missing", "MEDIA_ASSET_MISSING");

  const download = await createDownloadPlan(
    qr.asset.storageKey,
    qr.asset.mimeType,
    qr.asset.originalName,
  );
  const url =
    download.expiresIn === 0
      ? `${config.publicBaseUrl}/q/${qr.slug}/content${accessToken ? `?access=${encodeURIComponent(accessToken)}` : ""}`
      : download.url;
  return {
    ...base,
    media: {
      url,
      mimeType: qr.asset.mimeType,
      filename: qr.asset.originalName,
      bytes: qr.asset.byteSize,
    },
  };
}

export function accessTokenFor(qr: QrCode): string {
  return createViewToken(qr.id, qr.slug);
}

export function assertViewToken(token: string | undefined, qr: QrCode): void {
  if (!token || !verifyViewToken(token, qr.id, qr.slug))
    throw new HttpError(
      403,
      "View token is invalid or expired",
      "VIEW_TOKEN_INVALID",
    );
}

export type QrPayload = { text?: string; url?: string; upiPayload?: string };

export function payloadFor(kind: QrCode["kind"], payload: QrPayload): string {
  if (kind === "TEXT" && payload.text !== undefined)
    return JSON.stringify({ text: payload.text });
  if (kind === "URL" && payload.url !== undefined)
    return JSON.stringify({ url: payload.url });
  if (kind === "UPI" && payload.upiPayload !== undefined)
    return JSON.stringify({ upiPayload: payload.upiPayload });
  throw new HttpError(
    400,
    `Payload does not match QR kind ${kind}`,
    "PAYLOAD_KIND_MISMATCH",
  );
}

export function analyticsWhere(
  qrId: string,
  from?: Date,
  to?: Date,
): Prisma.ScanEventWhereInput {
  return {
    qrId,
    scannedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) },
  };
}
