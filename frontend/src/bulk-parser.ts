import * as XLSX from "xlsx";

export type BulkDraftRow = {
  id: string;
  label: string;
  targetUrl: string;
  customSlug: string;
  folderId: string;
  serverError?: string;
};

export type BulkCreatedItem = {
  rowIndex: number;
  id: string;
  label: string;
  slug: string;
  shortUrl: string;
  targetUrl: string;
  folderId: string | null;
};

export const SAMPLE_BULK_CSV = [
  "label,targetUrl,customSlug",
  "Summer Menu,https://example.com/menu,summer-menu",
  "Table 1 Feedback,https://example.com/feedback,",
  "Event Schedule,https://example.com/schedule,event-schedule-2026",
  "WiFi Guide,https://example.com/wifi,",
  "Contact Card,https://example.com/contact,",
].join("\r\n");

const RESERVED_SLUGS = new Set([
  "studio",
  "api",
  "auth",
  "bulk",
  "analytics",
  "developers",
  "q",
  "bio",
]);

const CUSTOM_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function mapRawRecord(
  record: Record<string, unknown>,
  index: number,
): BulkDraftRow {
  const byKey = new Map<string, string>();
  for (const [key, value] of Object.entries(record)) {
    byKey.set(normalizeHeader(key), value == null ? "" : String(value).trim());
  }

  const label =
    byKey.get("label") ?? byKey.get("title") ?? byKey.get("name") ?? "";
  const targetUrl =
    byKey.get("targeturl") ??
    byKey.get("url") ??
    byKey.get("destination") ??
    byKey.get("link") ??
    "";
  const customSlug =
    (byKey.get("customslug") ?? byKey.get("slug") ?? "").toLowerCase();
  const folderId = byKey.get("folderid") ?? byKey.get("folder") ?? "";

  return {
    id: `row-${Date.now()}-${index}`,
    label,
    targetUrl,
    customSlug,
    folderId,
  };
}

function splitCsvLines(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && clean[i + 1] === "\n") i += 1;
      row.push(cell);
      if (row.some((col) => col.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  if (row.some((col) => col.trim().length > 0)) {
    rows.push(row);
  }
  return rows;
}

export function parseCsvText(text: string): BulkDraftRow[] {
  const matrix = splitCsvLines(text);
  if (matrix.length < 2) return [];
  const headers = matrix[0];
  const parsed: BulkDraftRow[] = [];

  for (let rowIndex = 1; rowIndex < matrix.length; rowIndex += 1) {
    const values = matrix[rowIndex];
    const record: Record<string, unknown> = {};
    for (let col = 0; col < headers.length; col += 1) {
      record[headers[col]] = values[col] ?? "";
    }
    const mapped = mapRawRecord(record, rowIndex - 1);
    if (mapped.label || mapped.targetUrl || mapped.customSlug) {
      parsed.push(mapped);
    }
  }
  return parsed;
}

export function parseSpreadsheetBuffer(buffer: ArrayBuffer): BulkDraftRow[] {
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return [];
  const sheet = workbook.Sheets[firstSheet];
  const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
  });
  return records
    .map((record, index) => mapRawRecord(record, index))
    .filter((row) => row.label || row.targetUrl || row.customSlug);
}

export function validateDraftRow(
  row: BulkDraftRow,
  allRows: BulkDraftRow[],
): string | null {
  if (!row.label.trim()) return "Label is required";
  if (row.label.trim().length > 120) return "Label exceeds 120 chars";

  const url = row.targetUrl.trim();
  if (!url) return "Target URL is required";
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      return "URL must start with http:// or https://";
    }
  } catch {
    return "Invalid URL";
  }

  const slug = row.customSlug.trim().toLowerCase();
  if (slug) {
    if (RESERVED_SLUGS.has(slug)) return `Slug "${slug}" is reserved`;
    if (
      slug.length < 3 ||
      slug.length > 40 ||
      !CUSTOM_SLUG_PATTERN.test(slug)
    ) {
      return "Slug: 3–40 lowercase letters, numbers, hyphens";
    }
    const duplicates = allRows.filter(
      (other) => other.customSlug.trim().toLowerCase() === slug,
    );
    if (duplicates.length > 1) {
      return `Duplicate slug "${slug}" in table`;
    }
  }

  return row.serverError ?? null;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

export function buildSummaryCsv(created: BulkCreatedItem[]): string {
  const lines = ["label,slug,shortUrl,targetUrl,id"];
  for (const item of created) {
    lines.push(
      [
        escapeCsvCell(item.label),
        escapeCsvCell(item.slug),
        escapeCsvCell(item.shortUrl),
        escapeCsvCell(item.targetUrl),
        escapeCsvCell(item.id),
      ].join(","),
    );
  }
  return lines.join("\r\n");
}

export function safeZipFilename(
  label: string,
  slug: string,
  ext: "png" | "svg",
  usedNames: Set<string>,
): string {
  const base =
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || slug;
  let candidate = `${base}-${slug}.${ext}`;
  let counter = 2;
  while (usedNames.has(candidate)) {
    candidate = `${base}-${slug}-${counter}.${ext}`;
    counter += 1;
  }
  usedNames.add(candidate);
  return candidate;
}
