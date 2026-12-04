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
