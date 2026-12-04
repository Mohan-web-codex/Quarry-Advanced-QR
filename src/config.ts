import { createHash } from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

for (const envPath of ["backend/.env", ".env.local", ".env"]) {
  dotenv.config({ path: path.resolve(envPath), override: false });
}

const environment = { ...process.env };
if (!environment.TOKEN_SIGNING_SECRET && environment.BETTER_AUTH_SECRET) {
  environment.TOKEN_SIGNING_SECRET = environment.BETTER_AUTH_SECRET;
}
if (!environment.ANALYTICS_HASH_SECRET && environment.BETTER_AUTH_SECRET) {
  environment.ANALYTICS_HASH_SECRET = createHash("sha256")
    .update(`${environment.BETTER_AUTH_SECRET}:quarry-analytics`)
    .digest("hex");
}
if (!environment.STORAGE_DRIVER && environment.AWS_ENDPOINT_URL_S3) environment.STORAGE_DRIVER = "s3";
if (!environment.STORAGE_ENDPOINT && environment.AWS_ENDPOINT_URL_S3) environment.STORAGE_ENDPOINT = environment.AWS_ENDPOINT_URL_S3;
if (!environment.STORAGE_ACCESS_KEY_ID && environment.AWS_ACCESS_KEY_ID) environment.STORAGE_ACCESS_KEY_ID = environment.AWS_ACCESS_KEY_ID;
if (!environment.STORAGE_SECRET_ACCESS_KEY && environment.AWS_SECRET_ACCESS_KEY) environment.STORAGE_SECRET_ACCESS_KEY = environment.AWS_SECRET_ACCESS_KEY;
if (!environment.STORAGE_REGION && environment.AWS_REGION) environment.STORAGE_REGION = environment.AWS_REGION;
if (!environment.STORAGE_BUCKET && environment.S3_BUCKET_NAME) environment.STORAGE_BUCKET = environment.S3_BUCKET_NAME;
if (!environment.STORAGE_BUCKET && environment.STORAGE_DRIVER === "s3") environment.STORAGE_BUCKET = "quarry-media";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  PUBLIC_BASE_URL: z.string().url().default("http://localhost:4000"),
  PUBLIC_VIEWER_BASE_URL: z.string().url().default("http://localhost:5173"),
  DATABASE_URL: z.string().min(1),
  CORS_ORIGINS: z.string().default("http://localhost:5173,http://localhost:3000"),
  TOKEN_SIGNING_SECRET: z.string().min(32),
  ANALYTICS_HASH_SECRET: z.string().min(32),
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default(".data/uploads"),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_REGION: z.string().default("auto"),
  STORAGE_ENDPOINT: z.string().url().optional().or(z.literal("")),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(26_214_400),
  UPLOAD_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900),
  VIEW_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900)
});

const parsed = envSchema.safeParse(environment);
if (!parsed.success) {
  console.error("Invalid environment configuration", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const raw = parsed.data;

export const config = {
  ...raw,
  corsOrigins: raw.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
  localStorageDir: path.resolve(raw.STORAGE_LOCAL_DIR),
  publicBaseUrl: raw.PUBLIC_BASE_URL.replace(/\/$/, ""),
  viewerBaseUrl: raw.PUBLIC_VIEWER_BASE_URL.replace(/\/$/, "")
};

export type Config = typeof config;
