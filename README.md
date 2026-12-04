# Quarry API

Secure, account-free backend foundation for Quarry’s universal media-to-QR studio. The API is designed to be consumed by the future Next.js web client and Expo/React Native client through the same endpoints.

## What is implemented

- Anonymous QR creation for text, HTTPS URLs, hosted media, and direct UPI payloads.
- One-time management token instead of a login account. The token is returned only at creation and stored only as a salted scrypt hash.
- Dynamic media swapping and QR controls for non-UPI links: PIN, expiry, scan limit, disable/re-enable.
- Upload sessions with declared MIME/size, one-time claim protection, checksum capture, and local development or S3/R2-compatible storage.
- Public viewer manifest at `/q/:slug`, PIN unlock tokens, inline local media delivery, and signed S3 media URLs.
- Atomic scan-limit enforcement, privacy-preserving IP hashes, platform analytics, and request rate limiting.
- UPI parser/rebuilder with strict `upi://pay` validation, INR-only enforcement, amount/note locks, and direct raw payload output.
- Prisma/PostgreSQL schema and deployment architecture documentation.

## Quick start

Requirements: Node.js 20+, PostgreSQL 15+, and npm.

```powershell
Copy-Item .env.example .env
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run dev
```

The live check is available at `http://localhost:4000/health/live`. Use `docker compose up -d postgres` if you want the included local database container.

## API flow

1. `POST /api/v1/uploads` with `{ filename, mimeType, bytes }` for PDF, DOCX, image, audio, video, or text media.
2. `PUT` to the returned `uploadUrl`, then call `POST /api/v1/uploads/:uploadId/complete` when using S3/R2. Local uploads are marked ready by the PUT response.
3. `POST /api/v1/qrs` with one of:

   - `{ "kind": "TEXT", "text": "..." }`
   - `{ "kind": "URL", "url": "https://..." }`
   - `{ "kind": "MEDIA", "uploadId": "..." }`
   - `{ "kind": "UPI", "payload": "upi://pay?pa=merchant@bank", "lockAmount": "250" }`

4. For hosted QR kinds, encode the returned `publicUrl` in the client-side QR renderer. For UPI, encode the returned `qrCodeText` directly; do not wrap it in a redirect URL.
5. Store the returned `manageToken` immediately. Send it as `X-Quarry-Manage-Token` for dashboard operations.

## Important API endpoints

| Endpoint | Purpose |
| --- | --- |
| `POST /api/v1/qrs` | Create a QR record and receive the one-time management token |
| `GET/PATCH /api/v1/qrs/:id` | Read or update a QR with the management token |
| `GET /api/v1/qrs/:id/analytics` | Read non-UPI scan analytics |
| `POST /api/v1/uploads` | Start a validated upload session |
| `POST /api/v1/upi/rebuild` | Normalize and rebuild a raw UPI payload |
| `GET /q/:slug` | Public viewer manifest; records a scan |
| `POST /q/:slug/unlock` | Exchange a PIN for a short-lived viewer token |
| `GET /q/:slug/content` | Inline local-development media delivery |

The backend deliberately does not decode QR pixels or screenshot images. The web/mobile clients should decode screenshots locally with `jsQR`, ZXing, ML Kit, or Vision Camera, then send the extracted `upi://pay?...` string to `/api/v1/upi/rebuild`. This keeps payment screenshots private and keeps the backend stateless around image decoding.

## Account-free security model

There is no user table and no recoverable account session. A management token is generated with cryptographic randomness, returned once, and stored as a salted scrypt digest. Losing it means the QR cannot be edited; the client should offer an explicit “save/export token” step.

Public slugs are random and non-sequential. PINs are scrypt-hashed. Viewer tokens are short-lived HMAC-signed claims and can be sent as a bearer token or URL query token for media elements. Raw IP addresses are never stored; analytics keeps only an HMAC hash for approximate unique counts.

Production requirements:

- Set long random `TOKEN_SIGNING_SECRET` and `ANALYTICS_HASH_SECRET` values.
- Use `STORAGE_DRIVER=s3` with Supabase Storage, Cloudflare R2, or another S3-compatible bucket.
- Put the API behind TLS and a correctly configured single trusted proxy.
- Use an explicit `CORS_ORIGINS` list; do not use `*` in production.
- Add object-virus scanning and a retention worker before accepting untrusted business uploads at scale.
- Keep UPI as a direct raw payload. The backend rejects hosted UPI redirects, expiry, scan limits, analytics, and dynamic UPI mutation.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the shared web/mobile architecture, data lifecycle, threat model, and deployment boundaries.
