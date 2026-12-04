import type { RequestHandler } from "express";
import { prisma } from "../db.js";
import { verifySecret, bearerToken, verifyViewToken } from "../lib/security.js";
import { HttpError } from "./errors.js";
import { ownerIdForToken, resolveApiKey } from "./owner.js";

export const requireManager: RequestHandler = async (req, _res, next) => {
  try {
    const qrId = String(req.params.id);
    const bearer = bearerToken(req.header("authorization"));
    if (bearer) {
      const apiKey = await resolveApiKey(bearer);
      if (!apiKey) {
        throw new HttpError(401, "API key is invalid or revoked", "API_KEY_INVALID");
      }
      const qr = await prisma.qrCode.findUnique({
        select: { id: true, slug: true, userId: true },
        where: { id: qrId },
      });
      if (!qr) throw new HttpError(404, "QR code not found", "QR_NOT_FOUND");
      if (qr.userId !== apiKey.userId) {
        throw new HttpError(403, "API key does not own this QR code", "API_KEY_FORBIDDEN");
      }
      req.auth = { qrId: qr.id, slug: qr.slug, token: "api-key" };
      req.owner = { userId: apiKey.userId, token: "api-key", apiKeyId: apiKey.id };
      next();
      return;
    }

    const manageToken = req.header("x-quarry-manage-token")?.trim();
    const ownerToken = req.header("x-quarry-owner-token")?.trim();
    const token = manageToken || ownerToken;
    if (!token) {
      throw new HttpError(
        401,
        "A management token, owner token, or API key is required",
        "MANAGEMENT_TOKEN_REQUIRED",
      );
    }

    const qr = await prisma.qrCode.findUnique({
      select: { id: true, slug: true, userId: true, manageTokenHash: true },
      where: { id: qrId },
    });
    if (!qr) throw new HttpError(404, "QR code not found", "QR_NOT_FOUND");

    const matchesManageToken = await verifySecret(token, qr.manageTokenHash);
    if (matchesManageToken) {
      req.auth = { qrId: qr.id, slug: qr.slug, token };
      next();
      return;
    }

    if (
      ownerToken &&
      ownerToken.length >= 32 &&
      ownerToken.length <= 256 &&
      qr.userId &&
      qr.userId === ownerIdForToken(ownerToken)
    ) {
      req.auth = { qrId: qr.id, slug: qr.slug, token: ownerToken };
      req.owner = { userId: qr.userId, token: ownerToken };
      next();
      return;
    }

    throw new HttpError(403, "Management token is invalid", "MANAGEMENT_TOKEN_INVALID");
  } catch (error) {
    next(error);
  }
};

export function hasViewAccess(req: Parameters<RequestHandler>[0], qr: { id: string; slug: string; pinHash: string | null }): boolean {
  if (!qr.pinHash) return true;
  const token = bearerToken(req.header("authorization")) ?? (typeof req.query.access === "string" ? req.query.access : null);
  return Boolean(token && verifyViewToken(token, qr.id, qr.slug));
}
