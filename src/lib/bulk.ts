import { z } from "zod";
import { customSlugStatus, normalizeCustomSlug } from "./slugs.js";

function isHttpUrl(value: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export const bulkRowSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Label is required")
    .max(120, "Label must be 120 characters or fewer"),
  targetUrl: z
    .string()
    .trim()
    .url("Target URL must be a valid URL")
    .refine(isHttpUrl, "Only http(s) URLs are allowed"),
  customSlug: z.string().trim().optional().nullable(),
  folderId: z.string().trim().max(64).optional().nullable(),
});

export const bulkCreatePayloadSchema = z.union([
  z
    .array(z.unknown())
    .min(1, "At least one row is required")
    .max(100, "Maximum 100 rows per bulk request"),
  z.object({
    rows: z
      .array(z.unknown())
      .min(1, "At least one row is required")
      .max(100, "Maximum 100 rows per bulk request"),
  }),
]);

export type ValidatedBulkRow = {
  rowIndex: number;
  label: string;
  targetUrl: string;
  customSlug: string | null;
  folderId: string | null;
};

export type BulkRowError = {
  rowIndex: number;
  label?: string;
  message: string;
};

export function validateBulkRows(rawRows: unknown[]): {
  validRows: ValidatedBulkRow[];
  errors: BulkRowError[];
} {
  const validRows: ValidatedBulkRow[] = [];
  const errors: BulkRowError[] = [];
  const seenSlugs = new Set<string>();

  for (let rowIndex = 0; rowIndex < rawRows.length; rowIndex += 1) {
    const raw = rawRows[rowIndex];
    const maybeLabel =
      raw && typeof raw === "object" && "label" in raw && typeof raw.label === "string"
        ? raw.label.trim() || undefined
        : undefined;

    const parsed = bulkRowSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push({
        rowIndex,
        label: maybeLabel,
        message: parsed.error.issues[0]?.message ?? "Invalid row",
      });
      continue;
    }

    const rawSlug = parsed.data.customSlug?.trim() || "";
    let customSlug: string | null = null;
    if (rawSlug) {
      const normalized = normalizeCustomSlug(rawSlug);
      const status = customSlugStatus(normalized);
      if (status !== "available") {
        errors.push({
          rowIndex,
          label: parsed.data.label,
          message:
            status === "reserved"
              ? `Custom slug "${normalized}" is reserved`
              : "Custom slug must use 3–40 lowercase letters, numbers, and hyphens",
        });
        continue;
      }
      if (seenSlugs.has(normalized)) {
        errors.push({
          rowIndex,
          label: parsed.data.label,
          message: `Duplicate custom slug "${normalized}" in batch`,
        });
        continue;
      }
      seenSlugs.add(normalized);
      customSlug = normalized;
    }

    const folderId = parsed.data.folderId?.trim() || null;
    validRows.push({
      rowIndex,
      label: parsed.data.label,
      targetUrl: parsed.data.targetUrl,
      customSlug,
      folderId,
    });
  }

  return { validRows, errors };
}
