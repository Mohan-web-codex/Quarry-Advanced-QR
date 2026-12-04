import {
  createHash,
  createHmac,
  randomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual
} from "node:crypto";
import { promisify } from "node:util";
import { config } from "../config.js";

const scrypt = promisify(nodeScrypt);

export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashForLookup(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hashIp(ip: string | undefined): string | null {
  if (!ip) return null;
  return createHmac("sha256", config.ANALYTICS_HASH_SECRET).update(ip).digest("hex");
}

export async function hashSecret(value: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = (await scrypt(value, salt, 64)) as Buffer;
  return `${salt.toString("base64url")}.${derived.toString("base64url")}`;
}

export async function verifySecret(value: string, stored: string): Promise<boolean> {
  const [saltText, digestText] = stored.split(".");
  if (!saltText || !digestText) return false;

  try {
    const salt = Buffer.from(saltText, "base64url");
    const expected = Buffer.from(digestText, "base64url");
    const actual = (await scrypt(value, salt, expected.length)) as Buffer;
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

type ViewClaims = { qrId: string; slug: string; exp: number; scope: "view" };

function signClaims(claims: ViewClaims): string {
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createHmac("sha256", config.TOKEN_SIGNING_SECRET).update(body).digest("base64url");
  return `${body}.${signature}`;
}

export function createViewToken(qrId: string, slug: string): string {
  const exp = Math.floor(Date.now() / 1000) + config.VIEW_TOKEN_TTL_SECONDS;
  return signClaims({ qrId, slug, exp, scope: "view" });
}

export function verifyViewToken(token: string, qrId: string, slug: string): boolean {
  const [body, signature] = token.split(".");
  if (!body || !signature) return false;

  try {
    const expected = createHmac("sha256", config.TOKEN_SIGNING_SECRET).update(body).digest();
    const provided = Buffer.from(signature, "base64url");
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return false;

    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as ViewClaims;
    return claims.scope === "view" && claims.qrId === qrId && claims.slug === slug && claims.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function bearerToken(header: string | undefined): string | null {
  if (!header?.startsWith("Bearer ")) return null;
  const value = header.slice("Bearer ".length).trim();
  return value.length > 0 ? value : null;
}
