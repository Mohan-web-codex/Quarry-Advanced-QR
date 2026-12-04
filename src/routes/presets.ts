import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireOwner } from "../middleware/owner.js";
import { HttpError } from "../middleware/errors.js";
import { stylePresetConfigSchema } from "../lib/style.js";

const presetInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  config: stylePresetConfigSchema,
});

function isUniqueViolation(error: unknown): boolean {
  return (
    (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") ||
    (error instanceof Error && error.message.includes("Unique constraint"))
  );
}

export const presetsRouter = Router();
presetsRouter.use(requireOwner);

presetsRouter.get("/", async (req, res) => {
  const presets = await prisma.stylePreset.findMany({ where: { userId: req.owner!.userId }, orderBy: { createdAt: "asc" } });
  res.json(presets);
});

presetsRouter.post("/", async (req, res) => {
  const input = presetInputSchema.parse(req.body);
  try {
    const preset = await prisma.stylePreset.create({ data: { ...input, userId: req.owner!.userId } });
    res.status(201).json(preset);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, "A preset with that name already exists", "PRESET_NAME_TAKEN");
    }
    throw error;
  }
});

presetsRouter.delete("/:id", async (req, res) => {
  const deleted = await prisma.stylePreset.deleteMany({ where: { id: String(req.params.id), userId: req.owner!.userId } });
  if (deleted.count !== 1) throw new HttpError(404, "Preset not found", "PRESET_NOT_FOUND");
  res.status(204).end();
});
