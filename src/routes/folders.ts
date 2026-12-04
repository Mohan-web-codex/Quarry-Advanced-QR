import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireOwner } from "../middleware/owner.js";
import { HttpError } from "../middleware/errors.js";

const folderInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#8039DF"),
});

function isUniqueViolation(error: unknown): boolean {
  return (
    (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") ||
    (error instanceof Error && error.message.includes("Unique constraint"))
  );
}

export const foldersRouter = Router();
foldersRouter.use(requireOwner);

foldersRouter.get("/", async (req, res) => {
  const folders = await prisma.folder.findMany({
    where: { userId: req.owner!.userId },
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { qrs: true } } },
  });
  res.json(folders.map((folder) => ({
    id: folder.id,
    name: folder.name,
    color: folder.color,
    createdAt: folder.createdAt,
    qrCount: folder._count.qrs,
  })));
});

foldersRouter.post("/", async (req, res) => {
  const input = folderInputSchema.parse(req.body);
  try {
    const folder = await prisma.folder.create({ data: { ...input, userId: req.owner!.userId } });
    res.status(201).json({ id: folder.id, name: folder.name, color: folder.color, createdAt: folder.createdAt, qrCount: 0 });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "A folder with that name already exists", "FOLDER_NAME_TAKEN");
    }
    throw error;
  }
});

foldersRouter.patch("/:id", async (req, res) => {
  const input = folderInputSchema.partial().parse(req.body);
  const folder = await prisma.folder.findFirst({ where: { id: String(req.params.id), userId: req.owner!.userId } });
  if (!folder) throw new HttpError(404, "Folder not found", "FOLDER_NOT_FOUND");
  try {
    const updated = await prisma.folder.update({
      where: { id: folder.id },
      data: input,
      include: { _count: { select: { qrs: true } } },
    });
    res.json({
      id: updated.id,
      name: updated.name,
      color: updated.color,
      createdAt: updated.createdAt,
      qrCount: updated._count.qrs,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "A folder with that name already exists", "FOLDER_NAME_TAKEN");
    }
    throw error;
  }
});

foldersRouter.delete("/:id", async (req, res) => {
  const deleted = await prisma.folder.deleteMany({ where: { id: String(req.params.id), userId: req.owner!.userId } });
  if (deleted.count !== 1) throw new HttpError(404, "Folder not found", "FOLDER_NOT_FOUND");
  res.status(204).end();
});

foldersRouter.patch("/uncategorized/qrs/:qrId", async (req, res) => {
  const updated = await prisma.qrCode.updateMany({ where: { id: String(req.params.qrId), userId: req.owner!.userId }, data: { folderId: null } });
  if (updated.count !== 1) throw new HttpError(404, "QR code not found", "QR_NOT_FOUND");
  res.json({ id: String(req.params.qrId), folderId: null });
});

foldersRouter.patch("/:folderId/qrs/:qrId", async (req, res) => {
  const folder = await prisma.folder.findFirst({ where: { id: String(req.params.folderId), userId: req.owner!.userId }, select: { id: true } });
  if (!folder) throw new HttpError(404, "Folder not found", "FOLDER_NOT_FOUND");
  const updated = await prisma.qrCode.updateMany({ where: { id: String(req.params.qrId), userId: req.owner!.userId }, data: { folderId: folder.id } });
  if (updated.count !== 1) throw new HttpError(404, "QR code not found", "QR_NOT_FOUND");
  res.json({ id: String(req.params.qrId), folderId: folder.id });
});
