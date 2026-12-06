import path from "node:path";
import { config } from "../config.js";
import { HttpError } from "../middleware/errors.js";

export const MAX_UPLOAD_SIZE_BYTES = Math.min(
  config.MAX_UPLOAD_BYTES,
  25 * 1024 * 1024,
);

export const supportedMediaTypes = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "video/mp4",
  "video/webm",
]);

const extensionToMime: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

const mimeAliases: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "application/x-msword": "application/msword",
  "application/vnd.ms-word": "application/msword",
  "application/x-pdf": "application/pdf",
  "audio/x-mpeg": "audio/mpeg",
};

export function resolveMediaMimeType(mimeType: string, filename?: string): string {
  const baseMime = mimeType.split(";")[0]?.trim().toLowerCase() || "";
  const canonical = mimeAliases[baseMime] ?? baseMime;
  if (supportedMediaTypes.has(canonical)) {
    return canonical;
  }
  const ext = filename ? path.extname(filename).toLowerCase() : "";
  if (
    ext &&
    (!canonical ||
      canonical === "application/octet-stream" ||
      canonical === "binary/octet-stream" ||
      ((canonical === "application/zip" || canonical === "application/x-zip-compressed") &&
        ext === ".docx") ||
      (canonical === "application/vnd.ms-office" && (ext === ".doc" || ext === ".docx")))
  ) {
    const inferred = extensionToMime[ext];
    if (inferred) return inferred;
  }
  return canonical;
}

export function isSupportedMediaType(mimeType: string, filename?: string): boolean {
  return supportedMediaTypes.has(resolveMediaMimeType(mimeType, filename));
}

export function safeInlineFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  const base = path.basename(filename, ext).replace(/[^a-zA-Z0-9 _-]/g, "_").slice(0, 80) || "quarry-file";
  return `${base}${ext.replace(/[^a-z0-9.]/g, "")}`;
}

export function assertUploadSize(bytes: number): void {
  if (!Number.isSafeInteger(bytes) || bytes < 1) {
    throw new HttpError(400, "Upload size must be at least 1 byte", "INVALID_UPLOAD_SIZE");
  }
  if (bytes > MAX_UPLOAD_SIZE_BYTES) {
    throw new HttpError(
      413,
      "File exceeds the 25 MB maximum upload size",
      "UPLOAD_TOO_LARGE",
    );
  }
}
