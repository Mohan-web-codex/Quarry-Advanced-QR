# Quarry

Quarry is an account-free-by-default media-to-QR studio with optional Neon-managed email accounts. It turns a URL or uploaded file into a short, scannable QR destination, verifies the generated code in the browser, and lets the user export a guarded photo-blended composition.

The repository currently contains the shared TypeScript/Express API and a responsive Vite/React web client. The API contract is intentionally suitable for a future Expo client; a mobile app is not claimed as complete yet.

## What is built

### URL short links

- Creates random, non-sequential slugs for HTTPS destinations.
- Returns a clean viewer URL (`PUBLIC_VIEWER_BASE_URL/q/:slug`) and the exact QR payload.
- The web viewer fetches a JSON manifest; direct browser requests to the API URL redirect to the original destination.
- Management uses a one-time token rather than an account.

### File-to-QR hosting

- Accepts PDF, DOCX, image, audio, video, and text uploads after MIME and size validation.
- Uses upload sessions and direct PUT URLs so large files do not pass through the API process.
- Supports local development storage and S3-compatible Neon Object Storage through both Quarry `STORAGE_*` variables and Neon’s `AWS_*` / `S3_BUCKET_NAME` variables.
- Serves a viewer manifest with inline image/PDF/audio/video previews or a safe download fallback.

### Custom image QR editor

- Generates the standard QR at error-correction level H first.
- Draws an image layer behind the data modules, keeps the three finder patterns high contrast, and exposes direct drag/scale/opacity controls over a visible 4×4 guide.
- Runs `jsQR` against the original, dimmed/blurred, and downscaled canvas variants.
- Supports CTA frames outside the quiet zone: Scan Me, Open Menu, Open Form, Pay Here, or a custom label.
- Exports the verified composition as HD PNG, transparent PNG, vector SVG, or print-ready PDF.

### Batch 1 studio features

- Custom branded slugs are validated as lowercase alphanumeric/hyphen slugs from 3–40 characters.
- Reserved routes (`studio`, `api`, `auth`, `bulk`, `analytics`, `developers`, `q`, and `bio`) are blocked.
- `GET /api/v1/qrs/check-slug?slug=...` powers live availability feedback before creation.

### Optional email signup

- Managed Better Auth is enabled on the linked Neon production branch.
- The web studio uses `@neon/auth` directly for email/password sign-up, sign-in, session restoration, and sign-out.
- Auth remains separate from account-free QR creation; existing one-time management tokens continue to work.

### Batch 2 input tabs

- vCard creates a standard vCard 3.0 payload in the browser, including phone, email, company/role, website, and LinkedIn fields.
- WhatsApp creates a `https://wa.me/` link with normalized country/phone digits and an optional URL-encoded message.
- Multi-Link creates a hosted `BIO` QR backed by the `bio_pages` table. The Studio supports ordered buttons, live phone preview, optional avatar/theme color, branded slugs, and a mobile-first public viewer.

### Backend foundation

- Prisma schema for QR records, assets, upload sessions, and scan events.
- PIN locks, expiry, scan limits, disable/re-enable, dynamic URL/media updates, scan counts, platform analytics, and atomic scan-limit enforcement.
- Strict direct `upi://pay` parsing/rebuilding with amount/note locks. UPI remains a raw payload and is not wrapped in a hosted redirect.
- Helmet, explicit CORS, rate limits, bounded JSON bodies, safe filenames, path traversal checks, hashed management/PIN tokens, HMAC view tokens, and HMAC IP analytics.

## Current boundaries

- Neon credentials and live database/object-storage/auth checks are environment-dependent. The source is wired for Neon, but this workspace cannot claim a live cloud check unless the runtime can resolve and reach the supplied Neon endpoints.
- Prisma migrations are intentionally not committed; run the migration command against the intended Neon branch before production deployment.
- Screenshot-to-UPI pixel decoding is a client integration boundary, not a backend image-decoding feature. A future web/mobile scanner can decode locally with jsQR, ZXing, or ML Kit and send the extracted payload to `/api/v1/upi/rebuild`.
- No mobile app, share sheet, widget, or native camera pipeline is included in this web milestone.

## Architecture

```text
frontend/ (Vite + React + TypeScript)
   ├─ standard QR preview, jsQR stress tests, custom canvas editor
   ├─ URL/file/vCard/WhatsApp/Multi-Link composer and public /q/:slug viewer
   └─ direct PUT upload client

src/ (Express + TypeScript)
   ├─ /api/v1/qrs          QR creation, management, analytics
   ├─ /api/v1/uploads      validated upload sessions and completion
   ├─ /api/v1/upi          direct UPI normalization/rebuild
   └─ /q/:slug             public manifest, URL fallback redirect, media and bio viewers

Neon Postgres             ─ Prisma models and scan metadata
Neon Auth                 ─ Managed Better Auth users and sessions
Neon Object Storage       ─ private S3-compatible bucket, signed media URLs
```

## Local setup

Requirements: Node.js 20+, npm, and PostgreSQL 15+ or a reachable Neon branch.

```powershell
Copy-Item .env.example .env
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run dev
```

In a second terminal:

```powershell
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

The API runs at `http://localhost:4000`; the web studio runs at `http://localhost:5173`. Set `PUBLIC_VIEWER_BASE_URL=http://localhost:5173` and include that origin in `CORS_ORIGINS` so generated QR codes open the web viewer.

For managed email signup, run `neon init` for the linked branch, set `auth: true` in `neon.ts`, then run `neon deploy`. Copy the branch auth URL into `frontend/.env.local` as `VITE_NEON_AUTH_URL`. Add local and production frontend origins as Neon Auth trusted domains.

For Neon Object Storage, use the Neon-provided S3-compatible values:

```env
STORAGE_DRIVER=s3
AWS_ENDPOINT_URL_S3=https://your-storage-endpoint
AWS_ACCESS_KEY_ID=your-access-key
AWS_SECRET_ACCESS_KEY=your-secret-key
AWS_REGION=ap-southeast-1
S3_BUCKET_NAME=quarry-media
```

The API also accepts equivalent `STORAGE_ENDPOINT`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, `STORAGE_REGION`, and `STORAGE_BUCKET` names. Never commit `.env`, `.env.local`, or credentials.

## Verification commands

```powershell
# API workspace
npm run typecheck
npm run lint
npm run build
npm test

# Web workspace
cd frontend
npm run typecheck
npm run lint
npm run build
```

Health check: `GET /health/live`.

## Important API flow

1. `POST /api/v1/qrs` with `{ "kind": "URL", "url": "https://example.com" }`, or start a file upload with `POST /api/v1/uploads`.
2. Upload the file to the returned `uploadUrl`, then call `/api/v1/uploads/:uploadId/complete` for S3-compatible storage.
3. Create a `MEDIA` QR with the ready `uploadId`.
4. Encode `publicUrl` for hosted QR kinds. Encode `qrCodeText` directly for UPI.
5. Store the one-time `manageToken` immediately; it cannot be recovered.

Custom slugs are sent as `customSlug` on `POST /api/v1/qrs` and `PATCH /api/v1/qrs/:id`.

Multi-Link creation uses `POST /api/v1/qrs` with `kind: "BIO"`, `pageTitle`, optional `bio`, `avatarUrl`, `themeColor`, and an ordered `links` array. The Prisma schema includes `bio_pages`; apply the normal migration command against the intended Neon branch before deploying.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for lifecycle, security boundaries, and deployment notes.
