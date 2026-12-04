import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import {
  buildSummaryCsv,
  parseCsvText,
  parseSpreadsheetBuffer,
  safeZipFilename,
  SAMPLE_BULK_CSV,
  validateDraftRow,
} from "./bulk-parser";

test("parseCsvText parses sample CSV and quoted fields with commas", () => {
  const rows = parseCsvText(SAMPLE_BULK_CSV);
  assert.equal(rows.length, 5);
  assert.equal(rows[0]?.label, "Summer Menu");
  assert.equal(rows[0]?.customSlug, "summer-menu");

  const quoted = parseCsvText(
    '\uFEFFlabel,targetUrl,customSlug\n"Menu, Brunch",https://example.com/brunch,brunch-menu',
  );
  assert.equal(quoted.length, 1);
  assert.equal(quoted[0]?.label, "Menu, Brunch");
});

test("parseSpreadsheetBuffer parses XLSX workbooks into bulk rows", () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet([
    { label: "Sheet One", targetUrl: "https://example.com/1", customSlug: "sheet-one" },
    { label: "Sheet Two", targetUrl: "https://example.com/2", customSlug: "" },
  ]);
  XLSX.utils.book_append_sheet(wb, ws, "QRs");
  const arrayBuffer = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;

  const rows = parseSpreadsheetBuffer(arrayBuffer);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.customSlug, "sheet-one");
  assert.equal(rows[1]?.targetUrl, "https://example.com/2");
});

test("validateDraftRow flags invalid URLs and duplicate slugs", () => {
  const rows = parseCsvText(
    "label,targetUrl,customSlug\nOne,https://example.com/1,dup-slug\nTwo,not-a-url,dup-slug",
  );
  assert.match(validateDraftRow(rows[0], rows) ?? "", /Duplicate slug/);
  assert.equal(validateDraftRow(rows[1], rows), "Invalid URL");
});

test("buildSummaryCsv and safeZipFilename produce clean archive metadata", () => {
  const csv = buildSummaryCsv([
    {
      rowIndex: 0,
      id: "qr_1",
      label: 'Menu, "VIP"',
      slug: "vip-menu",
      shortUrl: "http://localhost:5173/q/vip-menu",
      targetUrl: "https://example.com/vip",
      folderId: null,
    },
  ]);
  assert.match(csv, /^label,slug,shortUrl,targetUrl,id/);
  assert.match(csv, /"Menu, ""VIP"""/);

  const used = new Set<string>();
  assert.equal(
    safeZipFilename("Summer Menu!", "abc123", "png", used),
    "summer-menu-abc123.png",
  );
});
