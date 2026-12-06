import { useEffect, useState, type CSSProperties } from "react";
import { API_BASE, apiRequest } from "../api";
import { parseVCardText } from "../formats";
import { contrastTextColor, downloadBlob } from "../qr-render";
import { BrandLogo, Icon } from "./Icons";

type Manifest = {
  kind: string;
  title: string | null;
  publicUrl: string;
  url?: string;
  text?: string;
  media?: { url: string; mimeType: string; filename: string; bytes: number };
  bio?: {
    pageTitle: string;
    bio: string | null;
    avatarUrl: string | null;
    themeColor: string;
    links: Array<{ id?: string; label: string; url: string }>;
  };
  privacy?: {
    pinProtected: boolean;
    maxScans: number | null;
    expiresAt: string | null;
  };
  scanCount: number;
};

function MediaPreview({ media }: { media: NonNullable<Manifest["media"]> }) {
  if (media.mimeType.startsWith("image/")) {
    return <img className="q-viewer-media" src={media.url} alt={media.filename} />;
  }
  if (media.mimeType === "application/pdf") {
    return (
      <iframe className="q-viewer-pdf" src={media.url} title={media.filename} />
    );
  }
  if (media.mimeType.startsWith("audio/")) {
    return <audio className="q-viewer-audio" src={media.url} controls />;
  }
  if (media.mimeType.startsWith("video/")) {
    return <video className="q-viewer-video" src={media.url} controls />;
  }
  return (
    <div className="q-viewer-dest">
      <p>{media.filename}</p>
      <a
        className="q-btn q-btn-pri"
        href={media.url}
        download={media.filename}
      >
        <Icon name="download" size={16} />
        Download file
      </a>
    </div>
  );
}

function BioViewer({ bio }: { bio: NonNullable<Manifest["bio"]> }) {
  const btnInk = contrastTextColor(bio.themeColor);
  return (
    <div
      className="q-bio-viewer"
      style={{ "--bio-color": bio.themeColor } as CSSProperties}
    >
      {bio.avatarUrl ? (
        <img className="q-phone-av" src={bio.avatarUrl} alt="" />
      ) : (
        <div className="q-phone-av q-phone-av-txt">Q</div>
      )}
      <h1>{bio.pageTitle}</h1>
      {bio.bio && <p className="q-mut">{bio.bio}</p>}
      <div className="q-bio-viewer-links">
        {bio.links.map((link) => (
          <a
            className="q-bio-viewer-btn"
            style={{ color: btnInk }}
            key={link.id || link.url}
            href={link.url}
            target="_blank"
            rel="noreferrer"
          >
            <span>{link.label}</span>
            <Icon name="arrow" size={15} />
          </a>
        ))}
      </div>
      <span className="q-mut q-bio-viewer-foot">Made with Quarry</span>
    </div>
  );
}

function VCardViewer({ rawText }: { rawText: string }) {
  const card = parseVCardText(rawText);
  const initials =
    (card.fullName.trim().match(/\b\w/g) || ["Q"])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "Q";
  const cleanTel = card.phone.replace(/[^\d+]/g, "");

  return (
    <div className="q-bio-viewer">
      <div className="q-phone-av q-phone-av-txt">{initials}</div>
      <h1>{card.fullName || "Contact Card"}</h1>
      {(card.jobTitle || card.companyRole) && (
        <p className="q-mut">
          {[card.jobTitle, card.companyRole].filter(Boolean).join(" · ")}
        </p>
      )}
      {card.address && <p className="q-mut">{card.address}</p>}
      {card.bio && <p className="q-mut">{card.bio}</p>}
      <div className="q-bio-viewer-links">
        <button
          type="button"
          className="q-btn q-btn-pri q-btn-wide"
          onClick={() =>
            downloadBlob(
              new Blob([rawText], { type: "text/vcard" }),
              `${(card.fullName || "contact").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.vcf`,
            )
          }
        >
          <Icon name="download" size={16} />
          Save contact (.vcf)
        </button>
        {cleanTel && (
          <a className="q-btn q-btn-wide" href={`tel:${cleanTel}`}>
            Call {card.phone}
          </a>
        )}
        {card.email && (
          <a className="q-btn q-btn-wide" href={`mailto:${card.email}`}>
            Email {card.email}
          </a>
        )}
        {card.website && (
          <a
            className="q-btn q-btn-wide"
            href={card.website}
            target="_blank"
            rel="noreferrer"
          >
            Visit website
          </a>
        )}
      </div>
      {(card.linkedin || card.instagram || card.xHandle) && (
        <div className="q-vso">
          {card.linkedin && (
            <a
              href={/^https?:\/\//i.test(card.linkedin) ? card.linkedin : `https://${card.linkedin}`}
              target="_blank"
              rel="noreferrer"
            >
              LinkedIn
            </a>
          )}
          {card.instagram && (
            <a
              href={`https://instagram.com/${card.instagram.replace(/^@/, "")}`}
              target="_blank"
              rel="noreferrer"
            >
              Instagram
            </a>
          )}
          {card.xHandle && (
            <a
              href={`https://x.com/${card.xHandle.replace(/^@/, "")}`}
              target="_blank"
              rel="noreferrer"
            >
              X
            </a>
          )}
        </div>
      )}
    </div>
  );
}

export function Viewer({ slug }: { slug: string }) {
  const [manifest, setManifest] = useState<Manifest>();
  const [error, setError] = useState<string>();
  const [pin, setPin] = useState("");
  const [needsPin, setNeedsPin] = useState(false);
  const storageKey = `quarry-view-token:${slug}`;

  async function load(token?: string) {
    const access = token || sessionStorage.getItem(storageKey);
    const query = access
      ? `?format=json&access=${encodeURIComponent(access)}`
      : "?format=json";
    const response = await fetch(
      `${API_BASE}/q/${encodeURIComponent(slug)}${query}`,
      { headers: { Accept: "application/json" } },
    );
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      setNeedsPin(true);
      return;
    }
    if (!response.ok) {
      throw new Error(data?.error?.message || "This QR code is not available.");
    }
    setManifest(data as Manifest);
  }

  useEffect(() => {
    void load().catch((cause: unknown) =>
      setError(
        cause instanceof Error ? cause.message : "Unable to load this QR code.",
      ),
    );
  }, [slug]);

  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    try {
      const data = await apiRequest<{ accessToken: string }>(
        `/q/${encodeURIComponent(slug)}/unlock`,
        { method: "POST", body: JSON.stringify({ pin }) },
      );
      sessionStorage.setItem(storageKey, data.accessToken);
      setNeedsPin(false);
      await load(data.accessToken);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "PIN unlock failed.");
    }
  }

  if (error && !needsPin) {
    return (
      <main className="q-viewer-page">
        <div className="q-card q-viewer-card">
          <BrandLogo compact />
          <h1>QR unavailable</h1>
          <p className="q-mut">{error}</p>
          <a className="q-btn q-btn-pri" href="/studio">
            Create a new QR
            <Icon name="arrow" size={16} />
          </a>
        </div>
      </main>
    );
  }

  if (needsPin) {
    return (
      <main className="q-viewer-page">
        <div className="q-card q-viewer-card">
          <BrandLogo compact />
          <div className="q-lock-badge">
            <Icon name="lock" size={20} />
          </div>
          <h1>Enter the access PIN</h1>
          <p className="q-mut">
            This QR code is protected. Your PIN stays only in this session.
          </p>
          <form onSubmit={unlock} className="q-form-stack">
            <label className="q-field">
              <span>4–12 digit PIN</span>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]{4,12}"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                autoFocus
                required
              />
            </label>
            <button className="q-btn q-btn-pri q-btn-wide" type="submit">
              Unlock
              <Icon name="arrow" size={16} />
            </button>
          </form>
          {error && (
            <div className="q-notice q-notice-err" role="alert">
              {error}
            </div>
          )}
        </div>
      </main>
    );
  }

  if (!manifest) {
    return (
      <main className="q-viewer-page">
        <div className="q-card q-viewer-card">
          <BrandLogo compact />
          <p className="q-mut">Loading Quarry viewer…</p>
        </div>
      </main>
    );
  }

  const isVCardText =
    manifest.kind === "TEXT" && manifest.text?.startsWith("BEGIN:VCARD");

  return (
    <main className="q-viewer-page">
      <div className="q-card q-viewer-card">
        <BrandLogo compact />
        {manifest.kind !== "BIO" && !isVCardText && (
          <h1>
            {manifest.title ||
              (manifest.kind === "MEDIA"
                ? manifest.media?.filename
                : "Shared QR")}
          </h1>
        )}
        {manifest.kind === "BIO" && manifest.bio && (
          <BioViewer bio={manifest.bio} />
        )}
        {isVCardText && manifest.text && (
          <VCardViewer rawText={manifest.text} />
        )}
        {manifest.kind === "TEXT" && !isVCardText && (
          <p className="q-viewer-text">{manifest.text}</p>
        )}
        {manifest.kind === "URL" && manifest.url && (
          <div className="q-viewer-dest">
            <a href={manifest.url} target="_blank" rel="noreferrer">
              {manifest.url}
            </a>
            <a
              className="q-btn q-btn-pri"
              href={manifest.url}
              target="_blank"
              rel="noreferrer"
            >
              Open destination
              <Icon name="arrow" size={16} />
            </a>
          </div>
        )}
        {manifest.kind === "MEDIA" && manifest.media && (
          <MediaPreview media={manifest.media} />
        )}
      </div>
    </main>
  );
}
