import assert from "node:assert/strict";
import test from "node:test";

process.env.TOKEN_SIGNING_SECRET ??= "test-token-signing-secret-1234567890";
process.env.ANALYTICS_HASH_SECRET ??= "test-analytics-secret-1234567890";
process.env.DATABASE_URL ??= "postgresql://postgres:postgres@localhost:5432/quarry";

const { assertUploadSize, isSupportedMediaType, resolveMediaMimeType, MAX_UPLOAD_SIZE_BYTES } = await import(
  "./media.js"
);
const { bulkCreatePayloadSchema } = await import("./bulk.js");

test("media allowlist accepts PDF, DOC/DOCX, PNG/JPG/WEBP, MP3/WAV, MP4/WEBM and rejects executables/HTML", () => {
  for (const mime of [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "image/png",
    "image/jpeg",
    "image/webp",
    "audio/mpeg",
    "audio/wav",
    "video/mp4",
    "video/webm",
  ]) {
    assert.equal(isSupportedMediaType(mime), true, `Expected ${mime} to be supported`);
  }
  assert.equal(isSupportedMediaType("text/html"), false);
  assert.equal(isSupportedMediaType("application/x-msdownload"), false);
  assert.equal(isSupportedMediaType("application/octet-stream", "proposal.docx"), true);
  assert.equal(
    resolveMediaMimeType("application/octet-stream", "letter.doc"),
    "application/msword",
  );
  assert.equal(
    resolveMediaMimeType("application/zip", "report.docx"),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  assert.equal(
    resolveMediaMimeType("application/x-zip-compressed", "report.docx"),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  assert.equal(
    resolveMediaMimeType("application/vnd.ms-office", "memo.doc"),
    "application/msword",
  );
  assert.equal(isSupportedMediaType("application/octet-stream", "evil.exe"), false);
  assert.equal(isSupportedMediaType("application/zip", "bundle.zip"), false);
});

test("assertUploadSize enforces strict 25 MB maximum", () => {
  assert.equal(MAX_UPLOAD_SIZE_BYTES, 25 * 1024 * 1024);
  assert.doesNotThrow(() => assertUploadSize(25 * 1024 * 1024));
  assert.throws(() => assertUploadSize(25 * 1024 * 1024 + 1));
});

test("bulkCreatePayloadSchema enforces 100 row maximum", () => {
  const rows100 = Array.from({ length: 100 }, (_, i) => ({
    label: `Row ${i}`,
    targetUrl: "https://example.com",
  }));
  assert.doesNotThrow(() => bulkCreatePayloadSchema.parse({ rows: rows100 }));
  assert.throws(() =>
    bulkCreatePayloadSchema.parse({
      rows: [...rows100, { label: "Row 101", targetUrl: "https://example.com" }],
    }),
  );
});
