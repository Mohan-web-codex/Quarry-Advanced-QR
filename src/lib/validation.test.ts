import assert from "node:assert/strict";
import test from "node:test";
import { createQrSchema, updateQrSchema } from "./validation.js";

test("createQrSchema accepts an ordered multi-link bio page", () => {
  const parsed = createQrSchema.parse({
    kind: "BIO",
    title: "Mohan profile",
    customSlug: "mohan-links",
    pageTitle: "Mohan Web",
    bio: "Designer and builder",
    themeColor: "#8039DF",
    links: [
      { id: "portfolio", label: "Portfolio", url: "https://example.com" },
      { id: "contact", label: "Contact", url: "https://example.com/contact" },
    ],
  });

  assert.equal(parsed.kind, "BIO");
  assert.equal(parsed.links[1]?.label, "Contact");
});

test("createQrSchema rejects non-http bio links", () => {
  assert.throws(() =>
    createQrSchema.parse({
      kind: "BIO",
      pageTitle: "Unsafe profile",
      themeColor: "#8039DF",
      links: [{ label: "Run", url: "javascript:alert(1)" }],
    }),
  );
});

test("createQrSchema persists optional styleConfig with rounded/form settings", () => {
  const parsed = createQrSchema.parse({
    kind: "URL",
    url: "https://example.com/menu",
    styleConfig: {
      darkColor: "#14171f",
      lightColor: "#ffe97a",
      dotStyle: "rounded",
      cornerStyle: "locked",
      frameStyle: "OPEN_MENU",
      customCtaLabel: "",
      transparentBg: false,
      imageMode: "form",
      blend: { opacity: 0.22, scale: 1, offsetX: 0, offsetY: 0 },
    },
  });
  assert.equal(parsed.kind, "URL");
  assert.equal(parsed.styleConfig?.dotStyle, "rounded");
  assert.equal(parsed.styleConfig?.imageMode, "form");
});

test("updateQrSchema validates BIO page fields and optional styleConfig", () => {
  const updated = updateQrSchema.parse({
    title: "Updated Links",
    pageTitle: "Updated Bio",
    themeColor: "#5a4bf2",
    links: [{ id: "site", label: "Site", url: "https://example.com" }],
    styleConfig: null,
  });
  assert.equal(updated.pageTitle, "Updated Bio");
  assert.equal(updated.links?.length, 1);
  assert.equal(updated.styleConfig, null);
});
