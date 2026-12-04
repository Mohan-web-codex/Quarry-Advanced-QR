import type { Request, RequestHandler } from "express";
import { createHmac } from "node:crypto";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { bearerToken, hashForLookup } from "../lib/security.js";
import { HttpError } from "./errors.js";

function ownerTokenFrom(req: Request): string | null {
  const token = req.header("x-quarry-owner-token");
  return token?.trim() || null;
}

export function ownerIdForToken(token: string): string {
  return createHmac("sha256", config.TOKEN_SIGNING_SECRET)
    .update(`owner:${token}`)
    .digest("hex");
}

export async function resolveApiKey(
  rawKey: string,
): Promise<{ id: string; userId: string } | null> {
  const trimmed = rawKey.trim();
  if (!trimmed.startsWith("qry_live_") || trimmed.length < 24 || trimmed.length > 128) {
    return null;
  }
  const keyHash = hashForLookup(trimmed);
  const record = await prisma.apiKey.findFirst({
    where: { keyHash, isActive: true },
    select: { id: true, userId: true },
  });
  if (!record) return null;
  await prisma.apiKey.update({
    where: { id: record.id },
    data: { lastUsedAt: new Date() },
  });
  return record;
}

export async function resolveBearerApiKey(req: Request): Promise<string | null> {
  if (req.owner?.apiKeyId) return req.owner.userId;
  const bearer = bearerToken(req.header("authorization"));
  if (!bearer) return null;
  const record = await resolveApiKey(bearer);
  if (!record) {
    throw new HttpError(401, "API key is invalid or revoked", "API_KEY_INVALID");
  }
  req.owner = { userId: record.userId, token: "api-key", apiKeyId: record.id };
  return record.userId;
}

export const requireOwner: RequestHandler = (req, _res, next) => {
  const token = ownerTokenFrom(req);
  if (!token || token.length < 32 || token.length > 256) {
    next(new HttpError(401, "An owner token is required", "OWNER_TOKEN_REQUIRED"));
    return;
  }
  req.owner = { userId: ownerIdForToken(token), token };
  next();
};

export const requireOwnerOrApiKey: RequestHandler = async (req, _res, next) => {
  try {
    const apiUserId = await resolveBearerApiKey(req);
    if (apiUserId) {
      next();
      return;
    }
    const token = ownerTokenFrom(req);
    if (!token || token.length < 32 || token.length > 256) {
      throw new HttpError(
        401,
        "An API key or owner token is required",
        "AUTH_REQUIRED",
      );
    }
    req.owner = { userId: ownerIdForToken(token), token };
    next();
  } catch (error) {
    next(error);
  }
};

export function optionalOwnerId(req: Request): string | null {
  const token = ownerTokenFrom(req);
  if (!token) return null;
  if (token.length < 32 || token.length > 256) {
    throw new HttpError(401, "Owner token is invalid", "OWNER_TOKEN_INVALID");
  }
  return ownerIdForToken(token);
}

export async function optionalOwnerOrApiKey(req: Request): Promise<string | null> {
  const apiUserId = await resolveBearerApiKey(req);
  if (apiUserId) return apiUserId;
  return optionalOwnerId(req);
}
