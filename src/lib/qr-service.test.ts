import assert from "node:assert/strict";
import test from "node:test";

process.env.TOKEN_SIGNING_SECRET ??= "test-token-signing-secret-1234567890";
process.env.ANALYTICS_HASH_SECRET ??= "test-analytics-secret-1234567890";
const { buildViewerManifest } = await import("./qr-service.js");

test("buildViewerManifest exposes the ordered bio page payload", async () => {
  const manifest = await buildViewerManifest({
    id: "qr-bio-test",
    slug: "mohan-links",
    kind: "BIO",
    title: "Mohan profile",
    payload: "{}",
    manageTokenHash: "hash",
    pinHash: null,
    expiresAt: null,
    maxScans: null,
    scanCount: 0,
    disabledAt: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    asset: null,
    bioPage: {
      id: "bio-test",
      qrId: "qr-bio-test",
      pageTitle: "Mohan Web",
      bio: "Designer and builder",
      avatarUrl: null,
      themeColor: "#8039DF",
      links: [
        {
          id: "portfolio",
          label: "Portfolio",
          url: "https://example.com/portfolio",
        },
        { id: "contact", label: "Contact", url: "https://example.com/contact" },
      ],
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    },
    scans: [],
  } as never);

  assert.deepEqual((manifest.bio as { links: unknown[] }).links, [
    {
      id: "portfolio",
      label: "Portfolio",
      url: "https://example.com/portfolio",
    },
    { id: "contact", label: "Contact", url: "https://example.com/contact" },
  ]);
});
