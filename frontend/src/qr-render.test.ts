import assert from "node:assert/strict";
import test from "node:test";
import { defaultStyleConfig, inferMediaMimeType } from "./api";
import {
  buildPdf,
  buildSvg,
  colorContrastRatio,
  computeQrGeometry,
  contrastTextColor,
} from "./qr-render";

test("computeQrGeometry gives non-zero CTA banner height when CTA is active", () => {
  const plain = computeQrGeometry(720, 29, false);
  assert.equal(plain.width, 720);
  assert.equal(plain.height, 720);
  assert.equal(plain.ctaHeight, 0);

  const framed = computeQrGeometry(720, 29, true);
  assert.equal(framed.width, 720);
  assert.ok(framed.ctaHeight > 60, `Expected non-zero ctaHeight, got ${framed.ctaHeight}`);
  assert.equal(framed.height, 720 + framed.ctaHeight);
  assert.equal(framed.bannerHeight, framed.height - framed.bannerTop);
  assert.ok(framed.bannerHeight >= framed.ctaHeight);
});

test("buildSvg omits solid background rect when transparent is true and includes non-zero CTA banner", () => {
  const transparentSvg = buildSvg(
    "https://quarry.app/q/demo",
    null,
    0.22,
    1,
    { x: 0, y: 0 },
    "",
    { ...defaultStyleConfig, transparentBg: true },
    true,
    512,
  );
  assert.match(transparentSvg, /width="512" height="512"/);
  assert.doesNotMatch(transparentSvg, /<rect width="512" height="512"/);

  const framedSvg = buildSvg(
    "https://quarry.app/q/demo",
    null,
    0.22,
    1,
    { x: 0, y: 0 },
    "Open Menu",
    defaultStyleConfig,
    false,
    1024,
  );
  assert.match(framedSvg, /Open Menu/);
  assert.match(framedSvg, /width="1024"/);

  const transparentFramedSvg = buildSvg(
    "https://quarry.app/q/demo",
    null,
    0.22,
    1,
    { x: 0, y: 0 },
    "Scan Me",
    { ...defaultStyleConfig, transparentBg: true, dotStyle: "dot" },
    true,
    512,
  );
  assert.match(transparentFramedSvg, /fill-rule="evenodd"/);
  assert.match(transparentFramedSvg, /<circle/);
});

test("buildPdf generates a valid PDF buffer with CTA frame and rounded/dot styles", async () => {
  const bytesRounded = await buildPdf(
    "https://quarry.app/q/menu",
    null,
    0.22,
    1,
    { x: 0, y: 0 },
    "Scan Me",
    { ...defaultStyleConfig, dotStyle: "rounded" },
  );
  assert.ok(bytesRounded.byteLength > 500);
  const header = new TextDecoder().decode(bytesRounded.slice(0, 5));
  assert.equal(header, "%PDF-");

  const bytesDot = await buildPdf(
    "https://quarry.app/q/invite",
    null,
    0.22,
    1,
    { x: 0, y: 0 },
    "RSVP",
    { ...defaultStyleConfig, dotStyle: "dot", transparentBg: true },
  );
  assert.ok(bytesDot.byteLength > 500);
  assert.equal(new TextDecoder().decode(bytesDot.slice(0, 5)), "%PDF-");
});

test("colorContrastRatio and contrastTextColor compute accurate WCAG contrast", () => {
  assert.ok(colorContrastRatio("#14171f", "#ffffff") > 15);
  assert.ok(colorContrastRatio("#cccccc", "#ffffff") < 2);
  assert.equal(contrastTextColor("#ffe97a"), "#14171f");
  assert.equal(contrastTextColor("#14171f"), "#ffffff");
});

test("inferMediaMimeType resolves .doc and .docx when browser omits MIME or reports octet-stream", () => {
  assert.equal(
    inferMediaMimeType({ name: "menu.docx", type: "" }),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  assert.equal(
    inferMediaMimeType({ name: "brief.doc", type: "application/octet-stream" }),
    "application/msword",
  );
  assert.equal(
    inferMediaMimeType({ name: "contract.docx", type: "application/zip" }),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  assert.equal(
    inferMediaMimeType({ name: "photo.webp", type: "image/webp" }),
    "image/webp",
  );
});
