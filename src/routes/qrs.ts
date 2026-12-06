import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { createViewToken, hashSecret, randomToken } from "../lib/security.js";
import { buildUpiPayload, parseUpiPayload } from "../lib/upi.js";
import {
  analyticsWhere,
  payloadFor,
  publicUrl,
  qrText,
} from "../lib/qr-service.js";
import {
  createQrSchema,
  analyticsQuerySchema,
  updateQrSchema,
} from "../lib/validation.js";
import { requireManager } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import type { CreateQrInput } from "../lib/validation.js";
import { customSlugStatus, normalizeCustomSlug } from "../lib/slugs.js";
import {
  optionalOwnerOrApiKey,
  requireOwnerOrApiKey,
} from "../middleware/owner.js";
import { createRateLimiter } from "../middleware/rate-limit.js";
import { routingRulesSchema } from "../lib/routing.js";
import {
  bulkCreatePayloadSchema,
  validateBulkRows,
  type BulkRowError,
  type ValidatedBulkRow,
} from "../lib/bulk.js";
import { removeLocalObject } from "../storage/storage.js";

export const qrsRouter = Router();

const bulkJobLimiter = createRateLimiter({
  name: "bulk-jobs",
  limit: 5,
  windowMs: 60 * 60 * 1000,
  message: "Bulk generator limit reached (5 bulk jobs/hour). Please try again later.",
  keyFor: (req) => req.owner?.userId ?? req.ip ?? "unknown",
});

const qrCreateLimiter = createRateLimiter([
  {
    name: "qr-create-user",
    limit: 30,
    windowMs: 60 * 60 * 1000,
    message: "QR creation limit reached (30 QRs/hour per account). Please wait before creating more.",
    keyFor: async (req) => await optionalOwnerOrApiKey(req),
  },
  {
    name: "qr-create-guest",
    limit: 5,
    windowMs: 60 * 60 * 1000,
    message: "Guest QR creation limit reached (5 QRs/hour). Please wait before creating more.",
    keyFor: async (req) => ((await optionalOwnerOrApiKey(req)) ? null : req.ip || "unknown"),
  },
]);

function baseResponse(qr: {
  id: string;
  slug: string;
  kind: string;
  title: string | null;
  styleConfig?: unknown;
  createdAt: Date;
  updatedAt: Date;
}) {
  const isUpi = qr.kind === "UPI";
  return {
    id: qr.id,
    slug: qr.slug,
    kind: qr.kind,
    title: qr.title,
    publicUrl: isUpi ? null : publicUrl(qr.slug),
    styleConfig: qr.styleConfig ?? null,
    createdAt: qr.createdAt,
    updatedAt: qr.updatedAt,
  };
}

async function uniqueSlug(
  requested?: string,
  excludeId?: string,
): Promise<string> {
  if (requested) {
    const slug = normalizeCustomSlug(requested);
    const status = customSlugStatus(slug);
    if (status !== "available")
      throw new HttpError(
        400,
        `Custom slug is ${status}`,
        `SLUG_${status.toUpperCase()}`,
      );
    const existing = await prisma.qrCode.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (existing && existing.id !== excludeId)
      throw new HttpError(409, "Custom slug is already in use", "SLUG_TAKEN");
    return slug;
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const slug = randomToken(8);
    if (
      !(await prisma.qrCode.findUnique({
        where: { slug },
        select: { id: true },
      }))
    )
      return slug;
  }
  throw new HttpError(
    503,
    "Could not allocate a public QR slug",
    "SLUG_ALLOCATION_FAILED",
  );
}

function payloadAndKind(input: CreateQrInput): {
  payload: string;
  assetUploadId?: string;
} {
  if (input.kind === "TEXT")
    return { payload: JSON.stringify({ text: input.text }) };
  if (input.kind === "URL")
    return { payload: JSON.stringify({ url: input.url }) };
  if (input.kind === "MEDIA")
    return { payload: JSON.stringify({}), assetUploadId: input.uploadId };
  if (input.kind === "BIO") return { payload: JSON.stringify({}) };
  return {
    payload: JSON.stringify({
      upiPayload: buildUpiPayload(
        parseUpiPayload(input.payload),
        input.lockAmount,
        input.lockNote,
      ),
    }),
  };
}

qrsRouter.get("/check-slug", async (req, res) => {
  const raw = typeof req.query.slug === "string" ? req.query.slug : "";
  const slug = normalizeCustomSlug(raw);
  const status = customSlugStatus(slug);
  if (status !== "available") {
    res.json({ slug, available: false, reason: status });
    return;
  }
  const existing = await prisma.qrCode.findUnique({
    where: { slug },
    select: { id: true },
  });
  res.json({ slug, available: !existing, reason: existing ? "taken" : null });
});

qrsRouter.post("/bulk", requireOwnerOrApiKey, bulkJobLimiter, async (req, res) => {
  const envelope = bulkCreatePayloadSchema.parse(req.body);
  const rawRows = Array.isArray(envelope) ? envelope : envelope.rows;
  const { validRows, errors } = validateBulkRows(rawRows);
  const allErrors: BulkRowError[] = [...errors];

  const candidateSlugs = validRows
    .map((row) => row.customSlug)
    .filter((slug): slug is string => Boolean(slug));
  const candidateFolderIds = Array.from(
    new Set(
      validRows
        .map((row) => row.folderId)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const [existingSlugs, ownedFolders] = await Promise.all([
    candidateSlugs.length > 0
      ? prisma.qrCode.findMany({
          where: { slug: { in: candidateSlugs } },
          select: { slug: true },
        })
      : Promise.resolve([]),
    candidateFolderIds.length > 0
      ? prisma.folder.findMany({
          where: { id: { in: candidateFolderIds }, userId: req.owner!.userId },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  const takenSlugSet = new Set(existingSlugs.map((item) => item.slug));
  const ownedFolderSet = new Set(ownedFolders.map((item) => item.id));
  const insertableRows: ValidatedBulkRow[] = [];

  for (const row of validRows) {
    if (row.customSlug && takenSlugSet.has(row.customSlug)) {
      allErrors.push({
        rowIndex: row.rowIndex,
        label: row.label,
        message: `Custom slug "${row.customSlug}" is already in use`,
      });
      continue;
    }
    if (row.folderId && !ownedFolderSet.has(row.folderId)) {
      allErrors.push({
        rowIndex: row.rowIndex,
        label: row.label,
        message: "Referenced folder was not found",
      });
      continue;
    }
    insertableRows.push(row);
  }

  allErrors.sort((a, b) => a.rowIndex - b.rowIndex);

  if (insertableRows.length === 0) {
    res.status(400).json({ created: [], errors: allErrors });
    return;
  }

  const usedSlugs = new Set<string>(candidateSlugs);
  const needGeneratedCount = insertableRows.filter((r) => !r.customSlug).length;
  const generatedPool: string[] = [];
  let attempts = 0;
  while (generatedPool.length < needGeneratedCount && attempts < 10) {
    attempts += 1;
    const needed = needGeneratedCount - generatedPool.length;
    const batchCandidates: string[] = [];
    for (let i = 0; i < needed + 4; i += 1) {
      const candidate = randomToken(8);
      if (!usedSlugs.has(candidate)) {
        usedSlugs.add(candidate);
        batchCandidates.push(candidate);
      }
    }
    const existing = await prisma.qrCode.findMany({
      where: { slug: { in: batchCandidates } },
      select: { slug: true },
    });
    const collided = new Set(existing.map((e) => e.slug));
    for (const candidate of batchCandidates) {
      if (!collided.has(candidate) && generatedPool.length < needGeneratedCount) {
        generatedPool.push(candidate);
      }
    }
  }
  if (generatedPool.length < needGeneratedCount) {
    throw new HttpError(503, "Could not allocate public QR slugs", "SLUG_ALLOCATION_FAILED");
  }

  const prepared = await Promise.all(
    insertableRows.map(async (row) => {
      const slug = row.customSlug ?? generatedPool.shift()!;
      const manageToken = randomToken(32);
      const manageTokenHash = await hashSecret(manageToken);
      return { row, slug, manageTokenHash };
    }),
  );

  const createdRecords = await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const inserted = [];
      for (const item of prepared) {
        const record = await tx.qrCode.create({
          data: {
            slug: item.slug,
            kind: "URL",
            title: item.row.label,
            payload: JSON.stringify({ url: item.row.targetUrl }),
            userId: req.owner!.userId,
            folderId: item.row.folderId,
            routingRules: Prisma.JsonNull,
            manageTokenHash: item.manageTokenHash,
          },
        });
        inserted.push({
          rowIndex: item.row.rowIndex,
          id: record.id,
          label: record.title ?? item.row.label,
          slug: record.slug,
          shortUrl: publicUrl(record.slug),
          targetUrl: item.row.targetUrl,
          folderId: record.folderId,
        });
      }
      return inserted;
    },
  );

  res.status(201).json({
    created: createdRecords,
    errors: allErrors,
  });
});

qrsRouter.get("/analytics/summary", requireOwnerOrApiKey, async (req, res) => {
  const qrs = await prisma.qrCode.findMany({
    where: { userId: req.owner!.userId, kind: { not: "UPI" } },
    orderBy: { scanCount: "desc" },
    select: {
      id: true,
      slug: true,
      kind: true,
      title: true,
      scanCount: true,
      pinHash: true,
      createdAt: true,
      disabledAt: true,
      folder: { select: { id: true, name: true, color: true } },
    },
  });
  const qrIds = qrs.map((q) => q.id);
  const events =
    qrIds.length > 0
      ? await prisma.scanEvent.findMany({
          where: { qrId: { in: qrIds } },
          select: { ipHash: true, platform: true, city: true, scannedAt: true },
          orderBy: { scannedAt: "desc" },
          take: 100_000,
        })
      : [];

  const byPlatform: Record<string, number> = {};
  const byCity: Record<string, number> = {};
  const byDay: Record<string, number> = {};
  for (const event of events) {
    const platform = event.platform ?? "unknown";
    byPlatform[platform] = (byPlatform[platform] ?? 0) + 1;
    const city = event.city?.trim() || "Unknown";
    byCity[city] = (byCity[city] ?? 0) + 1;
    const day = event.scannedAt.toISOString().slice(0, 10);
    byDay[day] = (byDay[day] ?? 0) + 1;
  }

  const totalCityEvents = events.length || 1;
  const topCities = Object.entries(byCity)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([city, count]) => ({
      city,
      count,
      share: Math.round((count / totalCityEvents) * 100),
    }));

  res.json({
    totalQrs: qrs.length,
    totalScans: qrs.reduce((sum, q) => sum + q.scanCount, 0),
    loggedEvents: events.length,
    uniqueScans: new Set(events.map((e) => e.ipHash).filter(Boolean)).size,
    byPlatform,
    byCity,
    topCities,
    byDay,
    topQrs: qrs.slice(0, 10).map((q) => ({
      id: q.id,
      slug: q.slug,
      kind: q.kind,
      title: q.title,
      publicUrl: publicUrl(q.slug),
      scanCount: q.scanCount,
      disabled: Boolean(q.disabledAt),
      pinProtected: Boolean(q.pinHash),
      folder: q.folder,
      createdAt: q.createdAt,
    })),
  });
});

qrsRouter.get("/", requireOwnerOrApiKey, async (req, res) => {
  const folderParam = typeof req.query.folderId === "string" ? req.query.folderId.trim() : "";
  const folderFilter =
    folderParam === "uncategorized"
      ? { folderId: null }
      : folderParam
        ? { folderId: folderParam }
        : {};
  const qrs = await prisma.qrCode.findMany({
    where: { userId: req.owner!.userId, ...folderFilter },
    orderBy: { createdAt: "desc" },
    include: { folder: true, bioPage: true, asset: true },
  });
  res.json(qrs.map((qr) => {
    let parsedPayload: { url?: string; text?: string } | null = null;
    try {
      parsedPayload = JSON.parse(qr.payload) as { url?: string; text?: string };
    } catch {
      parsedPayload = null;
    }
    return {
      ...baseResponse(qr),
      scanCount: qr.scanCount,
      maxScans: qr.maxScans,
      expiresAt: qr.expiresAt,
      disabled: Boolean(qr.disabledAt),
      pinProtected: Boolean(qr.pinHash),
      defaultUrl: qr.kind === "URL" ? (parsedPayload?.url ?? null) : null,
      text: qr.kind === "TEXT" ? (parsedPayload?.text ?? null) : null,
      folderId: qr.folderId,
      folder: qr.folder ? { id: qr.folder.id, name: qr.folder.name, color: qr.folder.color } : null,
      bioPage: qr.bioPage
        ? {
            pageTitle: qr.bioPage.pageTitle,
            bio: qr.bioPage.bio,
            avatarUrl: qr.bioPage.avatarUrl,
            themeColor: qr.bioPage.themeColor,
            links: qr.bioPage.links,
          }
        : null,
      asset: qr.asset
        ? {
            filename: qr.asset.originalName,
            mimeType: qr.asset.mimeType,
            bytes: qr.asset.byteSize,
            sha256: qr.asset.sha256,
          }
        : null,
      routingRules: qr.routingRules,
    };
  }));
});

qrsRouter.post("/", qrCreateLimiter, async (req, res) => {
  const input = createQrSchema.parse(req.body);
  const ownerId = await optionalOwnerOrApiKey(req);
  if (input.kind === "UPI" && (input.expiresAt || input.maxScans)) {
    throw new HttpError(
      400,
      "Expiry and scan limits are not available for direct UPI QRs",
      "UPI_CONTROLS_NOT_ALLOWED",
    );
  }
  if (input.kind === "UPI" && input.customSlug) {
    throw new HttpError(
      400,
      "Custom slugs are not available for direct UPI QRs",
      "UPI_CUSTOM_SLUG_BLOCKED",
    );
  }

  const slug = await uniqueSlug(input.customSlug);
  const requestedFolderId = "folderId" in input ? input.folderId : undefined;
  if (requestedFolderId) {
    if (!ownerId) {
      throw new HttpError(401, "An owner token is required to assign a folder", "OWNER_TOKEN_REQUIRED");
    }
    const folder = await prisma.folder.findFirst({
      where: { id: requestedFolderId, userId: ownerId },
      select: { id: true },
    });
    if (!folder) throw new HttpError(404, "Folder not found", "FOLDER_NOT_FOUND");
  }
  const manageToken = randomToken(32);
  const manageTokenHash = await hashSecret(manageToken);
  const pinHash =
    "pin" in input && input.pin ? await hashSecret(input.pin) : null;
  const { payload, assetUploadId } = payloadAndKind(input);

  const qr = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const created = await tx.qrCode.create({
      data: {
        slug,
        kind: input.kind,
        title: input.title ?? null,
        payload,
        userId: ownerId,
        folderId: requestedFolderId ?? null,
        routingRules: input.kind === "URL" && input.routingRules ? input.routingRules : Prisma.JsonNull,
        styleConfig: input.styleConfig ?? Prisma.JsonNull,
        manageTokenHash,
        pinHash,
        expiresAt: input.expiresAt ?? null,
        maxScans: input.kind === "UPI" ? null : (input.maxScans ?? null),
      },
    });

    if (assetUploadId) {
      const upload = await tx.uploadSession.findUnique({
        where: { id: assetUploadId },
      });
      if (
        !upload ||
        upload.status !== "READY" ||
        upload.claimedAt ||
        upload.expiresAt.getTime() <= Date.now()
      ) {
        throw new HttpError(
          409,
          "Upload is not ready or has already been claimed",
          "UPLOAD_NOT_READY",
        );
      }
      const claimed = await tx.uploadSession.updateMany({
        where: { id: upload.id, status: "READY", claimedAt: null },
        data: { claimedAt: new Date() },
      });
      if (claimed.count !== 1)
        throw new HttpError(
          409,
          "Upload has already been claimed",
          "UPLOAD_ALREADY_CLAIMED",
        );
      await tx.asset.create({
        data: {
          qrId: created.id,
          storageKey: upload.storageKey,
          originalName: upload.originalName,
          mimeType: upload.mimeType,
          byteSize: upload.uploadedBytes ?? upload.expectedBytes,
          sha256: upload.sha256,
        },
      });
    }
    if (input.kind === "BIO") {
      await tx.bioPage.create({
        data: {
          qrId: created.id,
          pageTitle: input.pageTitle,
          bio: input.bio ?? null,
          avatarUrl: input.avatarUrl ?? null,
          themeColor: input.themeColor,
          links: input.links,
        },
      });
    }
    return created;
  });

  res.status(201).json({
    ...baseResponse(qr),
    qrCodeText: qrText({ ...qr, payload } as typeof qr),
    manageToken,
    warning:
      "Save the management token now. It cannot be recovered because Quarry has no login account.",
    viewToken: qr.pinHash ? createViewToken(qr.id, qr.slug) : undefined,
  });
});

qrsRouter.get("/:id", requireManager, async (req, res) => {
  const qr = await prisma.qrCode.findUnique({
    where: { id: String(req.params.id) },
    include: { bioPage: true, folder: true },
  });
  if (!qr) throw new HttpError(404, "QR code not found", "QR_NOT_FOUND");
  const asset = await prisma.asset.findUnique({ where: { qrId: qr.id } });
  const payload = JSON.parse(qr.payload) as Record<string, unknown>;
  res.json({
    ...baseResponse(qr),
    qrCodeText: qrText(qr),
    payload,
    controls: {
      expiresAt: qr.expiresAt,
      maxScans: qr.maxScans,
      scanCount: qr.scanCount,
      disabled: Boolean(qr.disabledAt),
      pinProtected: Boolean(qr.pinHash),
    },
    asset: asset
      ? {
          filename: asset.originalName,
          mimeType: asset.mimeType,
          bytes: asset.byteSize,
          sha256: asset.sha256,
        }
      : null,
    bio: qr.bioPage
      ? {
          pageTitle: qr.bioPage.pageTitle,
          bio: qr.bioPage.bio,
          avatarUrl: qr.bioPage.avatarUrl,
          themeColor: qr.bioPage.themeColor,
          links: qr.bioPage.links,
        }
      : null,
    folder: qr.folder ? { id: qr.folder.id, name: qr.folder.name, color: qr.folder.color } : null,
    routingRules: qr.routingRules,
  });
});

qrsRouter.patch("/:id/routing-rules", requireOwnerOrApiKey, async (req, res) => {
  const routingRules = routingRulesSchema.nullable().parse(req.body.routingRules ?? null);
  const existing = await prisma.qrCode.findFirst({ where: { id: String(req.params.id), userId: req.owner!.userId }, select: { id: true, kind: true } });
  if (!existing) throw new HttpError(404, "QR code not found", "QR_NOT_FOUND");
  if (existing.kind !== "URL") throw new HttpError(400, "Scheduled redirects are only available for URL QRs", "SCHEDULE_URL_ONLY");
  const updated = await prisma.qrCode.update({
    where: { id: existing.id },
    data: { routingRules: routingRules === null ? Prisma.JsonNull : routingRules },
  });
  res.json({ id: updated.id, routingRules: updated.routingRules });
});

qrsRouter.patch("/:id", requireManager, async (req, res) => {
  const input = updateQrSchema.parse(req.body);
  const existing = await prisma.qrCode.findUnique({
    where: { id: String(req.params.id) },
    include: { asset: true },
  });
  if (!existing) throw new HttpError(404, "QR code not found", "QR_NOT_FOUND");

  if (existing.kind === "UPI") {
    const unsupported = Object.keys(input).filter(
      (key) => !["title", "disabled"].includes(key),
    );
    if (unsupported.length > 0)
      throw new HttpError(
        400,
        "Direct UPI QRs cannot be dynamically changed",
        "UPI_DYNAMIC_UPDATE_BLOCKED",
      );
  }

  if (
    input.maxScans !== undefined &&
    input.maxScans !== null &&
    input.maxScans < existing.scanCount
  ) {
    throw new HttpError(
      400,
      "maxScans cannot be lower than the current scan count",
      "SCAN_LIMIT_TOO_LOW",
    );
  }
  const pinHash =
    input.pin === undefined
      ? undefined
      : input.pin === null
        ? null
        : await hashSecret(input.pin);
  const nextSlug = input.customSlug
    ? await uniqueSlug(input.customSlug, existing.id)
    : undefined;
  const nextPayload =
    existing.kind === "TEXT" && input.text !== undefined
      ? payloadFor("TEXT", { text: input.text })
      : existing.kind === "URL" && input.url !== undefined
        ? payloadFor("URL", { url: input.url })
        : undefined;

  if (
    (input.text !== undefined && existing.kind !== "TEXT") ||
    (input.url !== undefined && existing.kind !== "URL")
  ) {
    throw new HttpError(
      400,
      "Payload field does not match QR kind",
      "PAYLOAD_KIND_MISMATCH",
    );
  }
  if (input.uploadId !== undefined && existing.kind !== "MEDIA")
    throw new HttpError(
      400,
      "Only media QRs can swap an upload",
      "MEDIA_UPLOAD_MISMATCH",
    );
  const hasBioUpdate =
    input.pageTitle !== undefined ||
    input.bio !== undefined ||
    input.avatarUrl !== undefined ||
    input.themeColor !== undefined ||
    input.links !== undefined;
  if (hasBioUpdate && existing.kind !== "BIO") {
    throw new HttpError(
      400,
      "Bio page fields are only available for BIO QRs",
      "BIO_KIND_MISMATCH",
    );
  }
  if (input.routingRules !== undefined && existing.kind !== "URL")
    throw new HttpError(
      400,
      "Scheduled redirects are only available for URL QRs",
      "SCHEDULE_URL_ONLY",
    );
  if (input.folderId !== undefined && input.folderId !== null) {
    const ownerId = existing.userId ?? (await optionalOwnerOrApiKey(req));
    if (!ownerId) {
      throw new HttpError(401, "An owner token is required to assign a folder", "OWNER_TOKEN_REQUIRED");
    }
    const folder = await prisma.folder.findFirst({
      where: { id: input.folderId, userId: ownerId },
      select: { id: true },
    });
    if (!folder) throw new HttpError(404, "Folder not found", "FOLDER_NOT_FOUND");
  }

  const updated = await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      let assetUpdate:
        | {
            storageKey: string;
            originalName: string;
            mimeType: string;
            byteSize: number;
            sha256: string | null;
          }
        | undefined;
      if (input.uploadId) {
        const upload = await tx.uploadSession.findUnique({
          where: { id: input.uploadId },
        });
        if (
          !upload ||
          upload.status !== "READY" ||
          upload.claimedAt ||
          upload.expiresAt.getTime() <= Date.now()
        ) {
          throw new HttpError(
            409,
            "Replacement upload is not ready or has already been claimed",
            "UPLOAD_NOT_READY",
          );
        }
        const claimed = await tx.uploadSession.updateMany({
          where: { id: upload.id, status: "READY", claimedAt: null },
          data: { claimedAt: new Date() },
        });
        if (claimed.count !== 1)
          throw new HttpError(
            409,
            "Replacement upload has already been claimed",
            "UPLOAD_ALREADY_CLAIMED",
          );
        assetUpdate = {
          storageKey: upload.storageKey,
          originalName: upload.originalName,
          mimeType: upload.mimeType,
          byteSize: upload.uploadedBytes ?? upload.expectedBytes,
          sha256: upload.sha256,
        };
      }

      const saved = await tx.qrCode.update({
        where: { id: existing.id },
        data: {
          slug: nextSlug,
          title: input.title,
          payload: nextPayload,
          folderId: input.folderId === undefined ? undefined : input.folderId,
          routingRules:
            input.routingRules === undefined
              ? undefined
              : input.routingRules === null
                ? Prisma.JsonNull
                : input.routingRules,
          styleConfig:
            input.styleConfig === undefined
              ? undefined
              : input.styleConfig === null
                ? Prisma.JsonNull
                : input.styleConfig,
          expiresAt: input.expiresAt,
          maxScans: input.maxScans,
          pinHash,
          disabledAt:
            input.disabled === undefined
              ? undefined
              : input.disabled
                ? new Date()
                : null,
        },
        include: { asset: true },
      });

      if (hasBioUpdate) {
        await tx.bioPage.update({
          where: { qrId: existing.id },
          data: {
            pageTitle: input.pageTitle,
            bio: input.bio,
            avatarUrl: input.avatarUrl,
            themeColor: input.themeColor,
            links: input.links,
          },
        });
      }

      if (assetUpdate) {
        await tx.asset.upsert({
          where: { qrId: existing.id },
          create: { qrId: existing.id, ...assetUpdate },
          update: assetUpdate,
        });
        return tx.qrCode.findUniqueOrThrow({
          where: { id: existing.id },
          include: { asset: true, bioPage: true },
        });
      }
      if (hasBioUpdate) {
        return tx.qrCode.findUniqueOrThrow({
          where: { id: existing.id },
          include: { asset: true, bioPage: true },
        });
      }
      return saved;
    },
  );

  res.json({
    ...baseResponse(updated),
    qrCodeText: qrText(updated),
    controls: {
      expiresAt: updated.expiresAt,
      maxScans: updated.maxScans,
      scanCount: updated.scanCount,
      disabled: Boolean(updated.disabledAt),
      pinProtected: Boolean(updated.pinHash),
    },
  });
});

qrsRouter.get("/:id/analytics", requireManager, async (req, res) => {
  const qr = await prisma.qrCode.findUnique({
    where: { id: String(req.params.id) },
    select: { id: true, kind: true },
  });
  if (!qr) throw new HttpError(404, "QR code not found", "QR_NOT_FOUND");
  if (qr.kind === "UPI")
    throw new HttpError(
      400,
      "Analytics are disabled for direct UPI QRs",
      "UPI_ANALYTICS_BLOCKED",
    );
  const range = analyticsQuerySchema.parse(req.query);
  const events = await prisma.scanEvent.findMany({
    where: analyticsWhere(qr.id, range.from, range.to),
    select: { ipHash: true, platform: true, city: true, scannedAt: true },
    orderBy: { scannedAt: "desc" },
    take: 100_000,
  });
  const byPlatform: Record<string, number> = {};
  const byCity: Record<string, number> = {};
  const byDay: Record<string, number> = {};
  for (const event of events) {
    const platform = event.platform ?? "unknown";
    byPlatform[platform] = (byPlatform[platform] ?? 0) + 1;
    const city = event.city?.trim() || "Unknown";
    byCity[city] = (byCity[city] ?? 0) + 1;
    const day = event.scannedAt.toISOString().slice(0, 10);
    byDay[day] = (byDay[day] ?? 0) + 1;
  }
  res.json({
    totalScans: events.length,
    uniqueScans: new Set(events.map((event) => event.ipHash).filter(Boolean))
      .size,
    byPlatform,
    byCity,
    byDay,
  });
});

qrsRouter.delete("/:id", requireManager, async (req, res) => {
  const existing = await prisma.qrCode.findUnique({
    where: { id: String(req.params.id) },
    include: { asset: true },
  });
  if (!existing) throw new HttpError(404, "QR code not found", "QR_NOT_FOUND");
  await prisma.qrCode.delete({ where: { id: existing.id } });
  if (existing.asset) {
    await removeLocalObject(existing.asset.storageKey).catch(() => undefined);
  }
  res.status(204).end();
});
