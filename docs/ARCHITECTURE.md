# Quarry system architecture

## Shared product boundary

The web app and future Expo app are clients of the same API and PostgreSQL database. They can share a TypeScript package later for API types, UPI validation, QR renderer settings, and scanability-test settings. The backend never needs to know whether a QR was created from web or mobile.

```text
Next.js web                  Expo mobile
  |                              |
  | HTTPS JSON + presigned PUT   |
  +--------------+---------------+
                 |
           Quarry API
    (validation, auth-by-token,
     viewer resolution, analytics)
        |                  |
   Neon Postgres       Neon Object Storage
  metadata + scans      large media
```

## QR pipelines

### Hosted media pipeline

`client -> upload session -> direct object upload -> QR metadata -> /q/:slug`

The QR contains only the public URL. The viewer endpoint checks disabled/expiry/scan-limit state, verifies a PIN viewer token if needed, atomically consumes a scan, and returns a typed manifest. The future frontend decides whether to render text, PDF, image, audio, video, or a link card.

### Direct UPI pipeline

`client decoder -> /api/v1/upi/rebuild -> client photo-QR renderer`

UPI never becomes a Quarry redirect. The API validates the payload, optionally locks `am` and `tn`, and returns a canonical raw `upi://pay?...` string. The final QR renderer on web or mobile encodes that string directly. No hosted controls or analytics are applied to UPI records.

### Client-side contact and messaging pipelines

The vCard tab emits a standard vCard 3.0 payload directly in the browser so native camera apps can offer a Save to Contacts action. The WhatsApp tab emits a normalized `https://wa.me/<number>` URL with an optional encoded message. These formats do not create database rows or hosted redirects; their QR payloads remain local to the Studio.

### Multi-Link bio pipeline

`Studio -> POST /api/v1/qrs (kind: BIO) -> QrCode + bio_pages -> /q/:slug manifest -> mobile-first bio viewer`

Bio pages store the title, short bio, optional avatar URL, theme color, and an ordered JSON link array in `bio_pages`. The QR still encodes the stable Quarry viewer URL, so branded slugs and future page updates remain possible without reprinting. The public viewer reuses the same privacy, expiry, scan-limit, and analytics boundary as other hosted QR kinds.

## Identity boundary

Neon Managed Better Auth is an optional identity layer for the web studio. The Vite client calls `@neon/auth` for email/password sign-up, sign-in, session restoration, and sign-out. QR creation remains account-free and continues to use one-time management tokens, so enabling Auth does not invalidate existing printed codes or management flows. Production deployments must register their frontend origin as a Neon Auth trusted domain.

## Storage lifecycle

1. A client declares filename, MIME type, and byte size.
2. The API validates the allowlist and maximum size, creates a short-lived one-time upload session, and returns a signed PUT URL.
3. The client uploads directly to S3/R2. The API verifies object size and records a checksum on completion.
4. Creating or swapping a media QR atomically claims the upload session and creates/updates the `Asset` row.
5. S3 viewers receive short-lived signed GET URLs. Local development serves media through the protected `/q/:slug/content` route.

Upload sessions are intentionally separate from QR records so unreliable mobile uploads can resume before the final QR creation call.

## Access model

| Operation | Credential |
| --- | --- |
| Create QR/upload session | Rate-limited anonymous request |
| Read/update QR | One-time management token in `X-Quarry-Manage-Token` |
| Read public QR | Unpredictable slug; PIN QRs additionally require a short-lived viewer token |
| Unlock PIN | PIN plus rate-limited public endpoint |
| Read analytics | Management token; unavailable for UPI |

This is intentionally not a substitute for multi-user identity. If teams, ownership transfer, billing, or recovery are added later, introduce an identity service and keep the management-token path as a migration-compatible capability token.

## Security and privacy decisions

- Security headers, strict CORS, JSON body limits, and rate limits are applied at the HTTP boundary.
- User-controlled URLs are limited to HTTP(S) to prevent `javascript:` and custom-scheme redirects.
- User uploads use an allowlisted MIME set and are served with their declared safe inline type; HTML is not accepted.
- Management tokens and PINs are never logged or stored in plaintext.
- IPs are HMAC-hashed with a server secret, so analytics does not retain raw network identifiers.
- Scan limits use a conditional database update so concurrent scans cannot exceed the configured maximum.
- Direct UPI is isolated from hosted-link controls to avoid mutating payment intent or making a payment QR dependent on Quarry availability.
- A production deployment should add antivirus scanning, a media transcoding/isolation worker, retention cleanup, audit logs, and a WAF.

## Deployment shape

- Next.js: Vercel or another edge/static host.
- API: Render, Fly.io, Railway, or a container platform with TLS and a single trusted proxy.
- Database: Neon Postgres using the Prisma schema in `prisma/schema.prisma`.
- Storage: Neon Object Storage private bucket (`quarry-media`) with presigned PUT/GET URLs. The storage adapter remains S3-compatible for local alternatives.
- Observability: structured logs using request IDs, database metrics, storage errors, rate-limit counters, and alerting on failed uploads/PIN abuse.

## Future shared packages

When the web and mobile clients are added, keep these in a workspace package such as `packages/core`:

- `QrKind`, viewer manifest, upload plan, analytics, and API response types.
- UPI parse/rebuild logic and field locks.
- QR renderer settings: ECC H, finder-pattern lock, dot/halftone parameters.
- Scanability stress-test cases and client-side decoder adapters.

Keep photo compositing and camera integrations client-side. The API should persist metadata and protect the payload boundary, not render pixels.
