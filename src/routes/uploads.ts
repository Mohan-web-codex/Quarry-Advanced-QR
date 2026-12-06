import { Router, type RequestHandler } from "express";
import { prisma } from "../db.js";
import { config } from "../config.js";
import { assertUploadSize, isSupportedMediaType, resolveMediaMimeType, safeInlineFilename } from "../lib/media.js";
import { randomToken } from "../lib/security.js";
import { uploadCreateSchema } from "../lib/validation.js";
import { createUploadPlan, inspectStoredObject, newStorageKey, storeLocalStream } from "../storage/storage.js";
import { HttpError } from "../middleware/errors.js";
import { optionalOwnerOrApiKey } from "../middleware/owner.js";
import { createRateLimiter } from "../middleware/rate-limit.js";

export const uploadsRouter = Router();

const uploadDailyLimiter = createRateLimiter({
  name: "upload-presign",
  limit: 20,
  windowMs: 24 * 60 * 60 * 1000,
  message: "Daily upload limit reached (20 uploads/day). Please try again tomorrow.",
  keyFor: async (req) => (await optionalOwnerOrApiKey(req)) ?? `ip:${req.ip || "unknown"}`,
});

const handlePresignUpload: RequestHandler = async (req, res) => {
  const input = uploadCreateSchema.parse(req.body);
  const mimeType = resolveMediaMimeType(input.mimeType, input.filename);
  if (!isSupportedMediaType(mimeType, input.filename)) {
    throw new HttpError(
      415,
      "Unsupported media type. Allowed: PDF, DOC/DOCX, PNG/JPG/WEBP, MP3/WAV, MP4/WEBM.",
      "UNSUPPORTED_MEDIA_TYPE",
    );
  }
  assertUploadSize(input.bytes);

  const id = randomToken(24);
  const storageKey = newStorageKey(null, input.filename);
  const expiresAt = new Date(Date.now() + config.UPLOAD_URL_TTL_SECONDS * 1000);
  await prisma.uploadSession.create({
    data: {
      id,
      storageKey,
      originalName: safeInlineFilename(input.filename),
      mimeType,
      expectedBytes: input.bytes,
      expiresAt,
    },
  });

  const plan = await createUploadPlan(storageKey, mimeType, input.bytes, id);
  res.status(201).json({ uploadId: id, ...plan, expiresAt });
};

uploadsRouter.post("/", uploadDailyLimiter, handlePresignUpload);
uploadsRouter.post("/presign", uploadDailyLimiter, handlePresignUpload);

uploadsRouter.put("/local/:id", async (req, res) => {
  if (config.STORAGE_DRIVER !== "local") throw new HttpError(404, "Local upload route is disabled", "ROUTE_NOT_FOUND");
  const session = await prisma.uploadSession.findUnique({ where: { id: req.params.id } });
  if (!session) throw new HttpError(404, "Upload session not found", "UPLOAD_NOT_FOUND");
  if (session.expiresAt.getTime() <= Date.now()) throw new HttpError(410, "Upload URL has expired", "UPLOAD_EXPIRED");
  if (session.status !== "PENDING") throw new HttpError(409, "Upload session is no longer writable", "UPLOAD_NOT_WRITABLE");

  const declaredBytes = Number(req.header("content-length"));
  if (Number.isFinite(declaredBytes) && declaredBytes !== session.expectedBytes) throw new HttpError(400, "Uploaded byte count does not match the declared size", "UPLOAD_SIZE_MISMATCH");
  let result: { bytes: number; sha256: string };
  try {
    result = await storeLocalStream(session.storageKey, req, session.expectedBytes);
  } catch (error) {
    if (error instanceof Error && error.message === "UPLOAD_SIZE_MISMATCH") throw new HttpError(400, "Uploaded byte count does not match the declared size", "UPLOAD_SIZE_MISMATCH");
    throw error;
  }
  await prisma.uploadSession.update({ where: { id: session.id }, data: { status: "READY", uploadedBytes: result.bytes, sha256: result.sha256 } });
  res.status(201).json({ uploadId: session.id, status: "READY", bytes: result.bytes, sha256: result.sha256 });
});

uploadsRouter.post("/:id/complete", async (req, res) => {
  const session = await prisma.uploadSession.findUnique({ where: { id: req.params.id } });
  if (!session) throw new HttpError(404, "Upload session not found", "UPLOAD_NOT_FOUND");
  if (session.expiresAt.getTime() <= Date.now()) throw new HttpError(410, "Upload URL has expired", "UPLOAD_EXPIRED");
  if (session.status === "READY") return res.json({ uploadId: session.id, status: session.status, bytes: session.uploadedBytes, sha256: session.sha256 });

  const object = await inspectStoredObject(session.storageKey);
  if (object.bytes !== session.expectedBytes) throw new HttpError(400, "Stored object size does not match the declared size", "UPLOAD_SIZE_MISMATCH");
  const expectedHash = typeof req.body?.sha256 === "string" ? req.body.sha256 : undefined;
  if (expectedHash && object.sha256 && expectedHash !== object.sha256) throw new HttpError(400, "Uploaded object checksum does not match", "UPLOAD_CHECKSUM_MISMATCH");

  const updated = await prisma.uploadSession.update({
    where: { id: session.id },
    data: { status: "READY", uploadedBytes: object.bytes, sha256: object.sha256 ?? expectedHash },
  });
  res.json({ uploadId: updated.id, status: updated.status, bytes: updated.uploadedBytes, sha256: updated.sha256 });
});
