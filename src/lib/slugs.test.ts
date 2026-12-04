import assert from "node:assert/strict";
import test from "node:test";
import { customSlugStatus, normalizeCustomSlug } from "./slugs.js";

test("normalizes and accepts branded slugs", () => {
  assert.equal(normalizeCustomSlug("  Mohan-Menu  "), "mohan-menu");
  assert.equal(customSlugStatus("Mohan-Menu"), "available");
});

test("rejects invalid and reserved branded slugs", () => {
  assert.equal(customSlugStatus("ab"), "invalid");
  assert.equal(customSlugStatus("hello_world"), "invalid");
  assert.equal(customSlugStatus("studio"), "reserved");
  assert.equal(customSlugStatus("q"), "reserved");
});
