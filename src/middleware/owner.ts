import type { RequestHandler } from "express";
import { createHmac } from "node:crypto";
import { config } from "../config.js";
import { HttpError } from "./errors.js";

function ownerTokenFrom(req: Parameters<RequestHandler>[0]): string | null {
  const token = req.header("x-quarry-owner-token");
  return token?.trim() || null;
}

export function ownerIdForToken(token: string): string {
  return createHmac("sha256", config.TOKEN_SIGNING_SECRET)
    .update(`owner:${token}`)
    .digest("hex");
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

export function optionalOwnerId(req: Parameters<RequestHandler>[0]): string | null {
  const token = ownerTokenFrom(req);
  if (!token) return null;
  if (token.length < 32 || token.length > 256) {
    throw new HttpError(401, "Owner token is invalid", "OWNER_TOKEN_INVALID");
  }
  return ownerIdForToken(token);
}
