import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { once } from "node:events";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { config } from "../config.js";
import { randomToken } from "../lib/security.js";

export type UploadPlan = {
  storageKey: string;
  uploadUrl: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresIn: number;
};

export type DownloadPlan = { url: string; expiresIn: number };

const s3 = config.STORAGE_DRIVER === "s3"
  ? new S3Client({
      region: config.STORAGE_REGION,
      endpoint: config.STORAGE_ENDPOINT || undefined,
      forcePathStyle: Boolean(config.STORAGE_ENDPOINT),
      credentials: config.STORAGE_ACCESS_KEY_ID && config.STORAGE_SECRET_ACCESS_KEY
        ? { accessKeyId: config.STORAGE_ACCESS_KEY_ID, secretAccessKey: config.STORAGE_SECRET_ACCESS_KEY }
        : undefined
    })
  : null;

function assertS3(): S3Client {
  if (!s3 || !config.STORAGE_BUCKET) throw new Error("S3 storage is not configured");
  return s3;
}

export function newStorageKey(qrId: string | null, filename: string): string {
  const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
  return `uploads/${qrId ?? "pending"}/${randomToken(12)}-${safe}`;
}

export async function createUploadPlan(storageKey: string, mimeType: string, bytes: number, uploadId: string): Promise<UploadPlan> {
  if (config.STORAGE_DRIVER === "local") {
    return {
      storageKey,
      uploadUrl: `${config.publicBaseUrl}/api/v1/uploads/local/${encodeURIComponent(uploadId)}`,
      method: "PUT",
      headers: { "Content-Type": mimeType, "Content-Length": String(bytes) },
      expiresIn: config.UPLOAD_URL_TTL_SECONDS
    };
  }

  const command = new PutObjectCommand({ Bucket: config.STORAGE_BUCKET, Key: storageKey, ContentType: mimeType, ContentLength: bytes });
  return {
    storageKey,
    uploadUrl: await getSignedUrl(assertS3(), command, { expiresIn: config.UPLOAD_URL_TTL_SECONDS }),
    method: "PUT",
    headers: { "Content-Type": mimeType, "Content-Length": String(bytes) },
    expiresIn: config.UPLOAD_URL_TTL_SECONDS
  };
}

export async function storeLocal(storageKey: string, body: Buffer): Promise<{ bytes: number; sha256: string }> {
  const fullPath = path.join(config.localStorageDir, storageKey);
  const root = path.resolve(config.localStorageDir);
  if (!fullPath.startsWith(`${root}${path.sep}`)) throw new Error("Invalid storage path");
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, body, { flag: "wx" });
  return { bytes: body.length, sha256: createHash("sha256").update(body).digest("hex") };
}

export async function storeLocalStream(storageKey: string, stream: NodeJS.ReadableStream, expectedBytes: number): Promise<{ bytes: number; sha256: string }> {
  const fullPath = path.join(config.localStorageDir, storageKey);
  const root = path.resolve(config.localStorageDir);
  if (!fullPath.startsWith(`${root}${path.sep}`)) throw new Error("Invalid storage path");
  await mkdir(path.dirname(fullPath), { recursive: true });

  const output = createWriteStream(fullPath, { flags: "wx" });
  const hash = createHash("sha256");
  let bytes = 0;
  try {
    for await (const chunk of stream as AsyncIterable<Buffer | string>) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.length;
      if (bytes > expectedBytes) throw new Error("UPLOAD_SIZE_MISMATCH");
      hash.update(buffer);
      await new Promise<void>((resolve, reject) => {
        output.write(buffer, (error) => error ? reject(error) : resolve());
      });
    }
    await new Promise<void>((resolve, reject) => {
      output.once("error", reject);
      output.end(() => resolve());
    });
    if (bytes !== expectedBytes) throw new Error("UPLOAD_SIZE_MISMATCH");
    return { bytes, sha256: hash.digest("hex") };
  } catch (error) {
    output.destroy();
    await once(output, "close").catch(() => undefined);
    await unlink(fullPath).catch(() => undefined);
    throw error;
  }
}

export async function inspectStoredObject(storageKey: string): Promise<{ bytes: number; sha256?: string }> {
  if (config.STORAGE_DRIVER === "local") {
    const fullPath = path.join(config.localStorageDir, storageKey);
    const body = await readFile(fullPath);
    return { bytes: body.length, sha256: createHash("sha256").update(body).digest("hex") };
  }

  const result = await assertS3().send(new HeadObjectCommand({ Bucket: config.STORAGE_BUCKET, Key: storageKey }));
  return { bytes: result.ContentLength ?? 0, sha256: result.Metadata?.sha256 };
}

export async function createDownloadPlan(storageKey: string, mimeType: string, filename: string): Promise<DownloadPlan> {
  if (config.STORAGE_DRIVER === "local") {
    return { url: `${config.publicBaseUrl}/api/v1/assets/${encodeURIComponent(storageKey)}`, expiresIn: 0 };
  }

  const command = new GetObjectCommand({
    Bucket: config.STORAGE_BUCKET,
    Key: storageKey,
    ResponseContentType: mimeType,
    ResponseContentDisposition: `inline; filename="${filename.replace(/"/g, "")}"`
  });
  return { url: await getSignedUrl(assertS3(), command, { expiresIn: 900 }), expiresIn: 900 };
}

export async function readLocalObject(storageKey: string): Promise<Buffer> {
  if (config.STORAGE_DRIVER !== "local") throw new Error("Local object access is disabled for S3 storage");
  const fullPath = path.join(config.localStorageDir, storageKey);
  return readFile(fullPath);
}

export async function removeLocalObject(storageKey: string): Promise<void> {
  if (config.STORAGE_DRIVER !== "local") return;
  const fullPath = path.join(config.localStorageDir, storageKey);
  await unlink(fullPath).catch(() => undefined);
}
