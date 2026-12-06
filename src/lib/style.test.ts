import assert from "node:assert/strict";
import test from "node:test";
import { stylePresetConfigSchema } from "./style.js";

test("stylePresetConfigSchema validates colors, dot style, corner style, frame, and blend settings", () => {
  const parsed = stylePresetConfigSchema.parse({
    darkColor: "#191736",
    lightColor: "#F5F6F8",
    dotStyle: "dot",
    cornerStyle: "locked",
    frameStyle: "OPEN_MENU",
    customCtaLabel: "",
    blend: { opacity: 0.25, scale: 1.15, offsetX: -12, offsetY: 18 },
  });
  assert.equal(parsed.dotStyle, "dot");
  assert.equal(parsed.frameStyle, "OPEN_MENU");
  assert.equal(parsed.transparentBg, false);
  assert.equal(parsed.imageMode, "blend");
});

test("stylePresetConfigSchema accepts rounded dots, transparentBg, form mode, and pixelColor", () => {
  const parsed = stylePresetConfigSchema.parse({
    darkColor: "#14171f",
    lightColor: "#ffffff",
    dotStyle: "rounded",
    cornerStyle: "locked",
    frameStyle: "SCAN_ME",
    customCtaLabel: "",
    transparentBg: true,
    imageMode: "form",
    pixelColor: { veilOpacity: 0.62, darkMultiplier: 0.28 },
    blend: { opacity: 0.22, scale: 1.0, offsetX: 0, offsetY: 0 },
  });
  assert.equal(parsed.dotStyle, "rounded");
  assert.equal(parsed.transparentBg, true);
  assert.equal(parsed.imageMode, "form");
  assert.equal(parsed.pixelColor?.veilOpacity, 0.62);
});

test("stylePresetConfigSchema rejects invalid hex colors or excessive blend opacity", () => {
  assert.throws(() =>
    stylePresetConfigSchema.parse({
      darkColor: "purple",
      lightColor: "#ffffff",
      dotStyle: "square",
      cornerStyle: "locked",
      frameStyle: "NONE",
      customCtaLabel: "",
      blend: { opacity: 0.9, scale: 1, offsetX: 0, offsetY: 0 },
    }),
  );
});
