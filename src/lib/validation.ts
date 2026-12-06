import { z } from "zod";
import { upiPayloadSchema } from "./upi.js";
import { routingRulesSchema } from "./routing.js";
import { stylePresetConfigSchema } from "./style.js";

const safeTitle = z.string().trim().min(1).max(120).optional();
const folderId = z.string().trim().min(1).max(64).optional();
function isHttpUrl(value: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
const expiry = z.coerce
  .date()
  .refine(
    (value) => value.getTime() > Date.now(),
    "expiresAt must be in the future",
  )
  .optional();
const customSlug = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(40)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "customSlug must use lowercase letters, numbers, and hyphens",
  )
  .optional();
const bioLink = z.object({
  id: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{1,40}$/)
    .optional(),
  label: z.string().trim().min(1).max(80),
  url: z
    .string()
    .url()
    .refine(isHttpUrl, "Only http(s) URLs are allowed"),
});
const bioLinks = z.array(bioLink).max(20);
const themeColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "themeColor must be a 6-digit hex color");

export const createQrSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("TEXT"),
    title: safeTitle,
    customSlug,
    folderId,
    text: z.string().min(1).max(200_000),
    styleConfig: stylePresetConfigSchema.optional(),
    expiresAt: expiry,
    maxScans: z.number().int().positive().max(10_000_000).optional(),
    pin: z
      .string()
      .regex(/^\d{4,12}$/)
      .optional(),
  }),
  z.object({
    kind: z.literal("URL"),
    title: safeTitle,
    customSlug,
    folderId,
    url: z
      .string()
      .url()
      .refine(isHttpUrl, "Only http(s) URLs are allowed"),
    routingRules: routingRulesSchema.optional(),
    styleConfig: stylePresetConfigSchema.optional(),
    expiresAt: expiry,
    maxScans: z.number().int().positive().max(10_000_000).optional(),
    pin: z
      .string()
      .regex(/^\d{4,12}$/)
      .optional(),
  }),
  z.object({
    kind: z.literal("MEDIA"),
    title: safeTitle,
    customSlug,
    folderId,
    uploadId: z.string().min(16).max(64),
    styleConfig: stylePresetConfigSchema.optional(),
    expiresAt: expiry,
    maxScans: z.number().int().positive().max(10_000_000).optional(),
    pin: z
      .string()
      .regex(/^\d{4,12}$/)
      .optional(),
  }),
  z.object({
    kind: z.literal("UPI"),
    title: safeTitle,
    customSlug,
    ...upiPayloadSchema.shape,
    styleConfig: stylePresetConfigSchema.optional(),
    expiresAt: expiry,
    maxScans: z.number().int().positive().max(10_000_000).optional(),
  }),
  z.object({
    kind: z.literal("BIO"),
    title: safeTitle,
    customSlug,
    folderId,
    pageTitle: z.string().trim().min(1).max(120),
    bio: z.string().trim().max(280).optional(),
    avatarUrl: z
      .string()
      .url()
      .refine(isHttpUrl, "Only http(s) URLs are allowed")
      .optional(),
    themeColor,
    links: bioLinks,
    styleConfig: stylePresetConfigSchema.optional(),
    expiresAt: expiry,
    maxScans: z.number().int().positive().max(10_000_000).optional(),
    pin: z
      .string()
      .regex(/^\d{4,12}$/)
      .optional(),
  }),
]);

export const updateQrSchema = z
  .object({
    title: safeTitle,
    customSlug,
    text: z.string().min(1).max(200_000).optional(),
    url: z
      .string()
      .url()
      .refine(isHttpUrl, "Only http(s) URLs are allowed")
      .optional(),
    routingRules: routingRulesSchema.nullable().optional(),
    styleConfig: stylePresetConfigSchema.nullable().optional(),
    folderId: z.string().trim().min(1).max(64).nullable().optional(),
    uploadId: z.string().min(16).max(64).optional(),
    pageTitle: z.string().trim().min(1).max(120).optional(),
    bio: z.string().trim().max(280).nullable().optional(),
    avatarUrl: z
      .string()
      .url()
      .refine(isHttpUrl, "Only http(s) URLs are allowed")
      .nullable()
      .optional(),
    themeColor: themeColor.optional(),
    links: bioLinks.optional(),
    expiresAt: z.coerce
      .date()
      .refine(
        (value) => value.getTime() > Date.now(),
        "expiresAt must be in the future",
      )
      .nullable()
      .optional(),
    maxScans: z.number().int().positive().max(10_000_000).nullable().optional(),
    pin: z
      .string()
      .regex(/^\d{4,12}$/)
      .nullable()
      .optional(),
    disabled: z.boolean().optional(),
  })
  .strict();

export const uploadCreateSchema = z.object({
  filename: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .refine(
      (value) => !/[\\/\0]/.test(value),
      "filename contains invalid characters",
    ),
  mimeType: z.string().trim().max(120).optional().default("application/octet-stream"),
  bytes: z.number().int().positive(),
});

export const unlockSchema = z.object({ pin: z.string().regex(/^\d{4,12}$/) });

export const analyticsQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type CreateQrInput = z.infer<typeof createQrSchema>;
