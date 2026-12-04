import type { RequestHandler } from "express";
import { prisma } from "../db.js";
import { verifySecret, bearerToken, verifyViewToken } from "../lib/security.js";
import { HttpError } from "./errors.js";

export const requireManager: RequestHandler = async (req, _res, next) => {
  try {
    const qrId = String(req.params.id);
    const token = req.header("x-quarry-manage-token") ?? req.header("x-quarry-owner-token");
    if (!token) throw new HttpError(401, "A management token is required", "MANAGEMENT_TOKEN_REQUIRED");

    const qr = await prisma.qrCode.findUnique({ select: { id: true, slug: true, manageTokenHash: true }, where: { id: qrId } });
    if (!qr || !(await verifySecret(token, qr.manageTokenHash))) {
      throw new HttpError(403, "Management token is invalid", "MANAGEMENT_TOKEN_INVALID");
    }

    req.auth = { qrId: qr.id, slug: qr.slug, token };
    next();
  } catch (error) {
    next(error);
  }
};

export function hasViewAccess(req: Parameters<RequestHandler>[0], qr: { id: string; slug: string; pinHash: string | null }): boolean {
  if (!qr.pinHash) return true;
  const token = bearerToken(req.header("authorization")) ?? (typeof req.query.access === "string" ? req.query.access : null);
  return Boolean(token && verifyViewToken(token, qr.id, qr.slug));
}
