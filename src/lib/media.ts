import path from "node:path";
import { config } from "../config.js";

export const supportedMediaTypes = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "video/mp4",
  "video/webm",
  "text/plain"
]);

export function isSupportedMediaType(mimeType: string): boolean {
  return supportedMediaTypes.has(mimeType.toLowerCase());
}

export function safeInlineFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  const base = path.basename(filename, ext).replace(/[^a-zA-Z0-9 _-]/g, "_").slice(0, 80) || "quarry-file";
  return `${base}${ext.replace(/[^a-z0-9.]/g, "")}`;
}

export function assertUploadSize(bytes: number): void {
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > config.MAX_UPLOAD_BYTES) {
    throw new Error(`Upload must be between 1 byte and ${config.MAX_UPLOAD_BYTES} bytes`);
  }
}
