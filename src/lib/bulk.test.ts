import assert from "node:assert/strict";
import test from "node:test";
import { validateBulkRows } from "./bulk.js";

test("validateBulkRows accepts valid rows and collects row-level validation errors", () => {
  const { validRows, errors } = validateBulkRows([
    {
      label: "Menu PDF",
      targetUrl: "https://example.com/menu",
      customSlug: "Menu-2026",
    },
    {
      label: "",
      targetUrl: "https://example.com/missing-label",
    },
    {
      label: "Unsafe Link",
      targetUrl: "javascript:alert(1)",
    },
    {
      label: "Malformed Link",
      targetUrl: "not-a-url",
    },
    {
      label: "Reserved Slug",
      targetUrl: "https://example.com/reserved",
      customSlug: "bulk",
    },
    {
      label: "Duplicate Slug",
      targetUrl: "https://example.com/dup",
      customSlug: "menu-2026",
    },
    {
      label: "Plain Dynamic",
      targetUrl: "https://example.com/plain",
      customSlug: "",
    },
  ]);

  assert.equal(validRows.length, 2);
  assert.equal(validRows[0]?.customSlug, "menu-2026");
  assert.equal(validRows[1]?.customSlug, null);

  assert.equal(errors.length, 5);
  assert.deepEqual(
    errors.map((e) => e.rowIndex),
    [1, 2, 3, 4, 5],
  );
});
