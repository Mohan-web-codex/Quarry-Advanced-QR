# Quarry

Quarry is an account-free-by-default QR studio and link platform built on Express, TypeScript, React, Vite, and Neon (Lakebase Postgres, Neon Object Storage, and Neon Managed Better Auth). It creates dynamic short links, hosted document/media viewers, Multi-Link bio pages, custom photo-blended QR codes with browser scanability verification, bulk CSV/XLSX batches, scan analytics, and a Bearer-authenticated Developer REST API with outgoing HMAC webhooks.

The repository contains the TypeScript/Express API (`src/`) and the responsive Vite/React web client (`frontend/`). The API contract is shared-client ready for a future mobile client.

## What is built

### Core QR Studio (`/`, `/studio`)
- **URL short links**: Dynamic redirects (`GET /q/:slug` and `GET /api/resolve/:slug`) with custom branded slugs (3–40 chars, reserved-route checks), optional folders, and optional privacy controls (PIN, expiry, max scans).
- **File-to-QR hosting**: Presigned upload sessions (`POST /api/uploads/presign` / `POST /api/v1/uploads`) supporting PDF, DOC/DOCX, PNG/JPG/WEBP, MP3/WAV, and MP4/WEBM up to **25 MB**, backed by Neon Object Storage (`quarry-media`) or local development storage.
- **4×4 Custom Image QR Editor**: Encodes at Error Correction Level **H**, composites an uploaded image behind data modules while keeping finder patterns locked, stress-tests scanability in-browser with `jsQR`, applies CTA frames (`Scan Me`, `Open Menu`, `Open Form`, `Pay Here`, or custom), and exports **PNG**, **Transparent PNG**, **SVG**, and **PDF**.
- **Contact, Messaging & Bio Tabs**: Browser-local **vCard 3.0** and **WhatsApp (`wa.me`)** payloads, plus hosted **Multi-Link Bio Pages** (`bio_pages`) with live mobile preview.

### Campaign Folders, Style Presets & Scheduled Redirects (`/qrs`)
- **Campaign Folders**: Color-coded `folders` (`GET/POST/PATCH/DELETE /api/folders`), filter pills, search, `"New Folder"` modal, and per-card folder assignment (`ON DELETE SET NULL`).
- **Saved Style Presets**: `style_presets` JSONB themes (`GET/POST/DELETE /api/presets`) storing ink/paper colors, module dot style (`square` / `dot`), locked corners, CTA frame, and blend settings—applied in one click from the Studio right panel.
- **Dynamic Swapping & Privacy Locks**: Update destination URLs, titles, custom slugs, PIN locks, scan limits, expiry dates, and pause/resume state per QR card (`PATCH /api/v1/qrs/:id`).
- **Scheduled Time-Based Redirects**: Timezone-aware time-window rules (`routing_rules` JSONB, including overnight windows) evaluated by `GET /api/resolve/:slug` and `GET /q/:slug` with default destination fallback.

### Bulk QR Generator (`/bulk`)
- Downloadable CSV template (`quarry-bulk-template.csv`), drag-and-drop `.csv` and `.xlsx` uploader (`xlsx`), inline editable preview table with validation, optional Saved Style Preset / CTA Frame / Folder assignment.
- Atomic batch creation via `POST /api/qrs/bulk` (max 100 rows per request) and client-side `.zip` bundle export (`jszip`) containing PNG or SVG QR files plus `quarry-bulk-summary.csv`.

### Scan Analytics (`/analytics`)
- Workspace overview (`GET /api/qrs/analytics/summary`) showing total scans, unique visitors (HMAC-hashed IPs), daily scan activity bars, OS/platform breakdowns, and top-performing QRs.

### Developers (API) & Outgoing Webhooks (`/developers`)
- **API Keys**: Create, list, and revoke `qry_live_...` keys (`GET/POST/DELETE /api/developer/keys`). Raw keys are shown once on creation; only SHA-256 hashes (`api_keys.key_hash`) are stored.
- **REST API (`/api/v1/*`)**: Authenticate with `Authorization: Bearer qry_live_...` for `POST /api/v1/qrs`, `GET /api/v1/qrs`, and `GET /api/v1/qrs/:id/analytics`.
- **Outgoing Webhooks**: Register endpoints (`GET/POST/DELETE /api/developer/webhooks`) and test delivery (`POST /api/developer/webhooks/:id/test`). Active `qr.scanned` events dispatch asynchronously with an `X-Quarry-Signature: sha256=...` HMAC header, 5-second timeout, and up to 2 retries.

### Centralized Rate Limiting & Abuse Protection
All rate-limited responses return HTTP `429` with standard `RateLimit-*`, `Retry-After` headers, and `{ error, retryAfterSeconds }`:
- **PIN Unlock** (`POST /api/resolve/:slug/unlock`, `POST /q/:slug/unlock`): 5 attempts / 15 min per IP + slug.
- **Media Upload Presign** (`POST /api/uploads/presign`, `POST /api/v1/uploads`): 20 uploads / day per user, 25 MB max, strict MIME allowlist.
- **Bulk Generator** (`POST /api/qrs/bulk`): 100 rows max / request, 5 jobs / hour per user.
- **Developer API** (`/api/v1/*` with Bearer key): 10 requests / min AND 100 requests / day per API key.
- **QR Creation** (`POST /api/qrs`, `POST /api/v1/qrs`): 30 QRs / hour per authenticated user (5 / hour per IP for guests).
- **Outgoing Webhooks**: 100 dispatches / day per user, 5s timeout, max 2 retries.
- **Scan Analytics Deduplication**: Never blocks redirects; deduplicates `ScanEvent` DB writes to max 1 log per IP per minute per QR.

### Optional Authentication (Neon Managed Better Auth)
- Email/password sign-up & sign-in plus Google OAuth (`Continue with Google`) via `@neon/auth`.
- Account-free Studio creation and one-time management tokens continue to work without logging in.

## Architecture

```text
frontend/ (Vite + React + TypeScript)
   ├─ /, /studio     Studio composer, 4×4 image editor, Style Presets, live jsQR check
   ├─ /qrs           My QRs & Folders, Dynamic Swapping, Privacy Locks, Schedule Redirects
   ├─ /bulk          CSV/XLSX bulk generator & ZIP archive exporter
   ├─ /analytics     Workspace scan totals, daily bars, OS breakdown
   ├─ /developers    API keys, curl quickstart, outgoing webhooks & tester
   └─ /q/:slug       Public viewer (URL, PDF/image/audio/video media, PIN unlock, Bio page)

src/ (Express + TypeScript)
   ├─ /api/qrs & /api/v1/qrs        QR CRUD, bulk, analytics, routing rules
   ├─ /api/folders                  Campaign folder CRUD & QR assignment
   ├─ /api/presets                  Saved QR style presets
   ├─ /api/resolve/:slug            Time-window redirect resolution & PIN unlock
   ├─ /api/developer                API keys & outgoing webhook management
   ├─ /api/uploads & /api/v1/uploads Presigned upload sessions & completion
   ├─ /api/v1/upi                   Direct UPI payload normalization/rebuild
   └─ /q/:slug                      Public viewer manifest, 302 redirect, PIN unlock

Neon Postgres             ─ Prisma schema (qr_codes, bio_pages, Asset, UploadSession, ScanEvent, folders, style_presets, api_keys, webhooks)
Neon Auth                 ─ Managed Better Auth (Email/Password + Google OAuth)
Neon Object Storage       ─ Private S3-compatible bucket (quarry-media) with signed URLs
```

## Developer API Quickstart

```bash
curl -X POST "http://localhost:4000/api/v1/qrs" \
  -H "Authorization: Bearer qry_live_YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"kind":"URL","title":"API Launch","url":"https://example.com"}'
```

## Local Setup

Requirements: Node.js 20+, npm, and PostgreSQL 15+ or a Neon branch.

```powershell
Copy-Item .env.example .env
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

In a second terminal:

```powershell
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

The API runs at `http://localhost:4000`; the web app runs at `http://localhost:5173`. Set `PUBLIC_VIEWER_BASE_URL=http://localhost:5173` and include that origin in `CORS_ORIGINS`.

For Neon Object Storage (`quarry-media`), set:

```env
STORAGE_DRIVER=s3
AWS_ENDPOINT_URL_S3=https://your-storage-endpoint
AWS_ACCESS_KEY_ID=your-access-key
AWS_SECRET_ACCESS_KEY=your-secret-key
AWS_REGION=ap-southeast-1
STORAGE_BUCKET=quarry-media
```

For Neon Managed Auth, configure `auth: true` in `neon.ts`, register your frontend origin as a Neon Auth trusted domain, and set `VITE_NEON_AUTH_URL` in `frontend/.env.local`. Never commit `.env`, `.env.local`, or credentials.

## Verification Commands

```powershell
# Backend API
npm run typecheck
npm run lint
npm run build
npm test

# Frontend Web Studio
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix frontend test
```

Health checks: `GET /health/live` and `GET /health/ready`.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for security boundaries and deployment notes.
