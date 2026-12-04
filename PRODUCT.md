# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Stack

delegated: keep the existing TypeScript/Express API and add a Vite React web client so the same API contract can serve a future Expo client.

## Users

People who need a QR code for a website, document, PDF, image, or custom image composition. They need to create a scannable result quickly, verify it, and share or download it without creating an account.

## Product Purpose

Quarry turns a destination or uploaded media asset into a short link and QR code. Success means the code is created quickly, the scan target is clear, and the exported code can be verified before it is shared or printed.

## Positioning

Quarry keeps the redirect and the payment payload separate: hosted media uses a short URL, while direct UPI content remains a raw payment payload. The product also lets a user compose a custom image QR while preserving high-contrast finder patterns.

## Operating Context

The primary surface is an in-browser workspace with a compact source composer, a live QR preview, a media viewer, and a custom image editor. The API is shared with a future mobile client and uses Neon Postgres plus S3-compatible Neon Object Storage.

## Capabilities and Constraints

- URL short links, media uploads, public viewer resolution, UPI payload rebuilding, privacy controls, and analytics are the backend capabilities currently represented in code.
- The first UI scope is the three core flows in the brief: URL-to-QR, document/PDF/image-to-QR, and a 4×4 custom image QR editor.
- Batch 1 adds custom branded slugs, CTA frames, print-ready PNG/SVG/PDF exports, and optional Neon-managed email signup.
- No login is required to create a QR; anonymous management tokens continue to protect edit operations.
- Frontend QR rendering and scanability checks run in the browser.
- The visual direction must follow the supplied design references and work at desktop and phone widths.

## Brand Commitments

The product is Quarry. Use the supplied reference images in `designref/` as the visual authority: SF Pro Display-style typography, white/floral-white surfaces, arsenic text, cultured secondary surfaces, and blue violet `#8039DF` as the accent.

## Evidence on Hand

- `designref/color&typography.png`
- `designref/homepage3.png`
- `designref/Landingpage.png`
- `designref/homepage.png.png`
- `designref/homepage1.png.png`
- `designref/mobileappref.png`
- `designref/mobileappref1.png`

The brief does not provide real customer logos, testimonials, usage statistics, pricing, or production analytics. The UI must not invent those claims.

## Product Principles

- Show the QR and its destination immediately.
- Keep the source type and the next action obvious.
- Make custom composition feel controlled, not decorative.
- Verify scanability before download.
- Keep the API boundary shared between web and mobile.

## Accessibility & Inclusion

Use visible labels, keyboard-operable controls, strong focus states, reduced-motion support, readable contrast, and responsive layouts that remain usable at phone widths.
