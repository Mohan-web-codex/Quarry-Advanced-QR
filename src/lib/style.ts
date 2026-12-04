import { z } from "zod";

export const stylePresetConfigSchema = z.object({
  darkColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  lightColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  dotStyle: z.enum(["square", "dot"]),
  cornerStyle: z.enum(["locked"]),
  frameStyle: z.enum(["NONE", "SCAN_ME", "OPEN_MENU", "OPEN_FORM", "PAY_HERE", "CUSTOM"]),
  customCtaLabel: z.string().trim().max(32),
  blend: z.object({
    opacity: z.number().min(0).max(0.45),
    scale: z.number().min(0.7).max(2.4),
    offsetX: z.number().min(-720).max(720),
    offsetY: z.number().min(-720).max(720),
  }),
});

export type StylePresetConfig = z.infer<typeof stylePresetConfigSchema>;
