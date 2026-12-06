import { z } from "zod";

export const stylePresetConfigSchema = z.object({
  darkColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  lightColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  dotStyle: z.enum(["square", "rounded", "dot"]),
  cornerStyle: z.enum(["locked"]),
  frameStyle: z.enum(["NONE", "SCAN_ME", "OPEN_MENU", "OPEN_FORM", "PAY_HERE", "CUSTOM"]),
  customCtaLabel: z.string().trim().max(32),
  transparentBg: z.boolean().optional().default(false),
  imageMode: z.enum(["blend", "form"]).optional().default("blend"),
  pixelColor: z
    .object({
      veilOpacity: z.number().min(0.2).max(0.85).default(0.62),
      darkMultiplier: z.number().min(0.15).max(0.6).default(0.28),
    })
    .optional(),
  blend: z.object({
    opacity: z.number().min(0).max(0.45),
    scale: z.number().min(0.5).max(2.4),
    offsetX: z.number().min(-720).max(720),
    offsetY: z.number().min(-720).max(720),
  }),
});

export type StylePresetConfig = z.infer<typeof stylePresetConfigSchema>;
