import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ChangeEvent,
  CSSProperties,
  PointerEvent as ReactPointerEvent,
} from "react";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { PDFDocument, rgb } from "pdf-lib";
import { authClient } from "./auth";
import { buildVCard, buildWhatsAppLink, type VCardFields } from "./formats";
import {
  API_BASE,
  apiRequest,
  ctaLabelFor,
  defaultStyleConfig,
  type CtaTemplate,
  type Folder,
  type RoutingRules,
  type StylePreset,
  type StylePresetConfig,
} from "./api";
import { ScheduleRedirectsEditor } from "./components/ScheduleRedirectsEditor";
import { MyQrsDashboard } from "./components/MyQrsDashboard";

const ACCEPTED_MEDIA = ".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt";

type Mode = "URL" | "MEDIA" | "VCARD" | "WHATSAPP" | "BIO";
type CreateResult = {
  id: string;
  slug: string;
  kind: string;
  title: string | null;
  publicUrl: string | null;
  qrCodeText: string;
  manageToken?: string;
};
type UploadPlan = {
  uploadId: string;
  uploadUrl: string;
  headers: Record<string, string>;
};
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
type Offset = { x: number; y: number };
type Matrix = { size: number; data: Uint8Array };
type AuthUser = { id: string; email: string; name?: string | null };
type BioLinkDraft = { id: string; label: string; url: string };

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const paths: Record<string, string> = {
    arrow: "M5 12h13M13 6l6 6-6 6",
    check: "m5 12 4 4L19 6",
    chevron: "m6 9 6 6 6-6",
    copy: "M8 8V6a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-2M5 8h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z",
    download: "M12 3v12m0 0 4-4m-4 4-4-4M5 21h14",
    file: "M6 3h8l4 4v14H6zM14 3v5h5",
    grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    globe:
      "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0 0c2.1-2.2 3.2-5.2 3.2-9S14.1 5.2 12 3c-2.1 2.2-3.2 5.2-3.2 9S9.9 18.8 12 21ZM3 12h18",
    image:
      "M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14H4zm0 11 4-4 3 3 2-2 5 5M9 8h.01",
    lock: "M6 10V8a6 6 0 0 1 12 0v2m-13 0h14v10H5z",
    plus: "M12 5v14M5 12h14",
    scan: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3",
    spark:
      "m12 3 1.4 5.6L19 10l-5.6 1.4L12 17l-1.4-5.6L5 10l5.6-1.4zM19 16l.6 2.4L22 19l-2.4.6L19 22l-.6-2.4L16 19l2.4-.6z",
    upload: "M12 16V4m0 0L7 9m5-5 5 5M5 20h14",
    x: "m6 6 12 12M18 6 6 18",
  };
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name] || paths.spark} />
    </svg>
  );
}

function qrMatrix(value: string): Matrix {
  const qr = QRCode.create(value, { errorCorrectionLevel: "H" }) as unknown as {
    modules: Matrix;
  };
  return qr.modules;
}

function hexToPdfRgb(hex: string) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : "101010";
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

function escapeXml(value: string): string {
  return value.replace(
    /[<>&'"]/g,
    (character) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        "'": "&apos;",
        '"': "&quot;",
      })[character] || character,
  );
}

function isFinderArea(row: number, col: number, size: number): boolean {
  return (
    (row <= 7 && col <= 7) ||
    (row <= 7 && col >= size - 8) ||
    (row >= size - 8 && col <= 7)
  );
}

function drawFinder(
  ctx: CanvasRenderingContext2D,
  cell: number,
  quiet: number,
  x: number,
  y: number,
  origin = 0,
  ink = "#101010",
  paper = "#ffffff",
) {
  const left = origin + (quiet + x - 1) * cell;
  const top = origin + (quiet + y - 1) * cell;
  ctx.fillStyle = paper;
  ctx.fillRect(left, top, cell * 8, cell * 8);
  ctx.fillStyle = ink;
  ctx.fillRect(
    origin + (quiet + x) * cell,
    origin + (quiet + y) * cell,
    cell * 7,
    cell * 7,
  );
  ctx.fillStyle = paper;
  ctx.fillRect(
    origin + (quiet + x + 1) * cell,
    origin + (quiet + y + 1) * cell,
    cell * 5,
    cell * 5,
  );
  ctx.fillStyle = ink;
  ctx.fillRect(
    origin + (quiet + x + 2) * cell,
    origin + (quiet + y + 2) * cell,
    cell * 3,
    cell * 3,
  );
}

function renderComposite(
  canvas: HTMLCanvasElement,
  value: string,
  image: HTMLImageElement | null,
  opacity: number,
  scale: number,
  offset: Offset,
  showGrid: boolean,
  ctaLabel = "",
  transparent = false,
  styleConfig: StylePresetConfig = defaultStyleConfig,
) {
  const drawSize = 720;
  const frameOffset = ctaLabel ? 50 : 0;
  const outputSize = drawSize + frameOffset;
  const quiet = 4;
  const matrix = qrMatrix(value);
  const cell = drawSize / (matrix.size + quiet * 2);
  const codeLeft = frameOffset + quiet * cell;
  const codeSize = matrix.size * cell;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  canvas.width = outputSize;
  canvas.height = outputSize;
  ctx.clearRect(0, 0, outputSize, outputSize);
  if (!transparent) {
    ctx.fillStyle = styleConfig.lightColor;
    ctx.fillRect(0, 0, outputSize, outputSize);
  }

  if (image?.complete && image.naturalWidth > 0) {
    const cover =
      Math.max(codeSize / image.naturalWidth, codeSize / image.naturalHeight) *
      scale;
    const width = image.naturalWidth * cover;
    const height = image.naturalHeight * cover;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.rect(codeLeft, codeLeft, codeSize, codeSize);
    ctx.clip();
    ctx.drawImage(
      image,
      codeLeft + (codeSize - width) / 2 + offset.x,
      codeLeft + (codeSize - height) / 2 + offset.y,
      width,
      height,
    );
    ctx.restore();
  }

  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (isFinderArea(row, col, matrix.size)) continue;
      if (matrix.data[row * matrix.size + col]) {
        ctx.fillStyle = styleConfig.darkColor;
        if (styleConfig.dotStyle === "dot") {
          ctx.beginPath();
          ctx.arc(
            codeLeft + (col + 0.5) * cell,
            codeLeft + (row + 0.5) * cell,
            cell * 0.44,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        } else {
          ctx.fillRect(
            codeLeft + col * cell,
            codeLeft + row * cell,
            Math.ceil(cell),
            Math.ceil(cell),
          );
        }
      }
    }
  }

  drawFinder(ctx, cell, quiet, 0, 0, frameOffset, styleConfig.darkColor, styleConfig.lightColor);
  drawFinder(ctx, cell, quiet, matrix.size - 7, 0, frameOffset, styleConfig.darkColor, styleConfig.lightColor);
  drawFinder(ctx, cell, quiet, 0, matrix.size - 7, frameOffset, styleConfig.darkColor, styleConfig.lightColor);

  if (showGrid) {
    ctx.save();
    ctx.strokeStyle = "rgba(128, 57, 223, .35)";
    ctx.lineWidth = 1;
    for (let index = 1; index < 4; index += 1) {
      const position = codeLeft + (codeSize * index) / 4;
      ctx.beginPath();
      ctx.moveTo(position, codeLeft);
      ctx.lineTo(position, codeLeft + codeSize);
      ctx.moveTo(codeLeft, position);
      ctx.lineTo(codeLeft + codeSize, position);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (ctaLabel) {
    ctx.fillStyle = styleConfig.darkColor;
    ctx.fillRect(
      0,
      frameOffset + drawSize,
      outputSize,
      outputSize - frameOffset - drawSize,
    );
    ctx.fillStyle = "#ffffff";
    ctx.font =
      "700 22px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      ctaLabel,
      outputSize / 2,
      frameOffset + drawSize + (outputSize - frameOffset - drawSize) / 2,
    );
  }
}

function scanScore(source: HTMLCanvasElement, expected?: string): number {
  const tests = [
    { width: source.width, filter: "none" },
    { width: 420, filter: "brightness(.7) blur(.55px)" },
    { width: 260, filter: "brightness(.82)" },
  ];
  let passed = 0;
  for (const test of tests) {
    const canvas = document.createElement("canvas");
    canvas.width = test.width;
    canvas.height = test.width;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    ctx.filter = test.filter;
    ctx.drawImage(source, 0, 0, test.width, test.width);
    ctx.filter = "none";
    const image = ctx.getImageData(0, 0, test.width, test.width);
    const decoded = jsQR(image.data, image.width, image.height);
    if (decoded && (!expected || decoded.data === expected)) passed += 1;
  }
  return Math.round((passed / tests.length) * 100);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function StandardQr({
  value,
  ctaLabel = "",
  styleConfig,
  blendImage,
}: {
  value: string;
  ctaLabel?: string;
  styleConfig: StylePresetConfig;
  blendImage: HTMLImageElement | null;
}) {
  const [dataUrl, setDataUrl] = useState<string>();
  const [score, setScore] = useState<number>();
  useEffect(() => {
    const canvas = document.createElement("canvas");
    renderComposite(
      canvas,
      value,
      blendImage,
      styleConfig.blend.opacity,
      styleConfig.blend.scale,
      { x: styleConfig.blend.offsetX, y: styleConfig.blend.offsetY },
      false,
      "",
      false,
      styleConfig,
    );
    setDataUrl(canvas.toDataURL("image/png"));
    setScore(scanScore(canvas, value));
  }, [value, styleConfig, blendImage]);
  return (
    <>
      <div className="qr-frame" style={{ backgroundColor: styleConfig.lightColor }}>
        {dataUrl ? (
          <img className="qr-standard" src={dataUrl} alt="Generated QR code" />
        ) : (
          <div className="qr-loading" aria-label="Generating QR code" />
        )}
        {ctaLabel && (
          <div
            className="qr-frame-label"
            style={{ backgroundColor: styleConfig.darkColor }}
          >
            {ctaLabel}
          </div>
        )}
      </div>
      <div className="score-row">
        <span>Scanability</span>
        <strong>{score ?? "—"}%</strong>
      </div>
      <div className="score-bar">
        <span style={{ width: `${score ?? 0}%` }} />
      </div>
    </>
  );
}

function svgFinder(
  cell: number,
  quiet: number,
  x: number,
  y: number,
  origin: number,
  ink = "#101010",
  paper = "#ffffff",
): string {
  const left = origin + (quiet + x - 1) * cell;
  const top = origin + (quiet + y - 1) * cell;
  return [
    `<rect x="${left}" y="${top}" width="${cell * 8}" height="${cell * 8}" fill="${paper}"/>`,
    `<rect x="${origin + (quiet + x) * cell}" y="${origin + (quiet + y) * cell}" width="${cell * 7}" height="${cell * 7}" fill="${ink}"/>`,
    `<rect x="${origin + (quiet + x + 1) * cell}" y="${origin + (quiet + y + 1) * cell}" width="${cell * 5}" height="${cell * 5}" fill="${paper}"/>`,
    `<rect x="${origin + (quiet + x + 2) * cell}" y="${origin + (quiet + y + 2) * cell}" width="${cell * 3}" height="${cell * 3}" fill="${ink}"/>`,
  ].join("");
}

function buildSvg(
  value: string,
  image: HTMLImageElement | null,
  opacity: number,
  scale: number,
  offset: Offset,
  ctaLabel: string,
  styleConfig: StylePresetConfig = defaultStyleConfig,
): string {
  const drawSize = 720;
  const frameOffset = ctaLabel ? 50 : 0;
  const outputSize = drawSize + frameOffset;
  const quiet = 4;
  const matrix = qrMatrix(value);
  const cell = drawSize / (matrix.size + quiet * 2);
  const codeLeft = frameOffset + quiet * cell;
  const codeSize = matrix.size * cell;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${outputSize}" height="${outputSize}" viewBox="0 0 ${outputSize} ${outputSize}" shape-rendering="${styleConfig.dotStyle === "dot" ? "geometricPrecision" : "crispEdges"}">`,
    `<rect width="100%" height="100%" fill="${styleConfig.lightColor}"/>`,
  ];
  if (image?.complete && image.naturalWidth > 0) {
    const cover =
      Math.max(codeSize / image.naturalWidth, codeSize / image.naturalHeight) *
      scale;
    const width = image.naturalWidth * cover;
    const height = image.naturalHeight * cover;
    const x = codeLeft + (codeSize - width) / 2 + offset.x;
    const y = codeLeft + (codeSize - height) / 2 + offset.y;
    parts.push(
      `<image href="${image.src}" x="${x}" y="${y}" width="${width}" height="${height}" opacity="${opacity}" preserveAspectRatio="none"/>`,
    );
  }
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (
        !isFinderArea(row, col, matrix.size) &&
        matrix.data[row * matrix.size + col]
      ) {
        if (styleConfig.dotStyle === "dot") {
          parts.push(
            `<circle cx="${codeLeft + (col + 0.5) * cell}" cy="${codeLeft + (row + 0.5) * cell}" r="${cell * 0.44}" fill="${styleConfig.darkColor}"/>`,
          );
        } else {
          parts.push(
            `<rect x="${codeLeft + col * cell}" y="${codeLeft + row * cell}" width="${cell + 0.1}" height="${cell + 0.1}" fill="${styleConfig.darkColor}"/>`,
          );
        }
      }
    }
  }
  parts.push(
    svgFinder(
      cell,
      quiet,
      0,
      0,
      frameOffset,
      styleConfig.darkColor,
      styleConfig.lightColor,
    ),
  );
  parts.push(
    svgFinder(
      cell,
      quiet,
      matrix.size - 7,
      0,
      frameOffset,
      styleConfig.darkColor,
      styleConfig.lightColor,
    ),
  );
  parts.push(
    svgFinder(
      cell,
      quiet,
      0,
      matrix.size - 7,
      frameOffset,
      styleConfig.darkColor,
      styleConfig.lightColor,
    ),
  );
  if (ctaLabel)
    parts.push(
      `<rect x="0" y="${frameOffset + drawSize}" width="${outputSize}" height="${outputSize - frameOffset - drawSize}" fill="${styleConfig.darkColor}"/><text x="${outputSize / 2}" y="${frameOffset + drawSize + 32}" fill="#fff" font-family="Arial, sans-serif" font-size="22" font-weight="700" text-anchor="middle">${escapeXml(ctaLabel)}</text>`,
    );
  parts.push("</svg>");
  return parts.join("");
}

async function buildPdf(
  value: string,
  image: HTMLImageElement | null,
  opacity: number,
  scale: number,
  offset: Offset,
  ctaLabel: string,
  styleConfig: StylePresetConfig = defaultStyleConfig,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const matrix = qrMatrix(value);
  const quiet = 4;
  const drawSize = 500;
  const labelHeight = ctaLabel ? 42 : 0;
  const top = 110;
  const left = (612 - drawSize) / 2;
  const cell = drawSize / (matrix.size + quiet * 2);
  const codeLeft = left + quiet * cell;
  const codeTop = top;
  const codeSize = matrix.size * cell;
  const paper = hexToPdfRgb(styleConfig.lightColor);
  const ink = hexToPdfRgb(styleConfig.darkColor);
  page.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: paper });
  if (image?.complete && image.naturalWidth > 0) {
    const cover =
      Math.max(codeSize / image.naturalWidth, codeSize / image.naturalHeight) *
      scale;
    const width = image.naturalWidth * cover;
    const height = image.naturalHeight * cover;
    const x = codeLeft + (codeSize - width) / 2 + offset.x;
    const y = 792 - (codeTop + (codeSize - height) / 2 + height) + offset.y;
    const embedded = image.src.startsWith("data:image/jpeg")
      ? await pdf.embedJpg(image.src)
      : await pdf.embedPng(image.src);
    page.drawImage(embedded, { x, y, width, height, opacity });
  }
  const rect = (
    x: number,
    y: number,
    width: number,
    height: number,
    color = ink,
  ) => page.drawRectangle({ x, y: 792 - y - height, width, height, color });
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (
        !isFinderArea(row, col, matrix.size) &&
        matrix.data[row * matrix.size + col]
      ) {
        if (styleConfig.dotStyle === "dot") {
          page.drawCircle({
            x: codeLeft + (col + 0.5) * cell,
            y: 792 - (codeTop + (row + 0.5) * cell),
            size: cell * 0.44,
            color: ink,
          });
        } else {
          rect(
            codeLeft + col * cell,
            codeTop + row * cell,
            cell + 0.1,
            cell + 0.1,
          );
        }
      }
    }
  }
  const pdfFinder = (x: number, y: number) => {
    rect(
      left + (quiet + x - 1) * cell,
      codeTop + (quiet + y - 1) * cell,
      cell * 8,
      cell * 8,
      paper,
    );
    rect(
      left + (quiet + x) * cell,
      codeTop + (quiet + y) * cell,
      cell * 7,
      cell * 7,
    );
    rect(
      left + (quiet + x + 1) * cell,
      codeTop + (quiet + y + 1) * cell,
      cell * 5,
      cell * 5,
      paper,
    );
    rect(
      left + (quiet + x + 2) * cell,
      codeTop + (quiet + y + 2) * cell,
      cell * 3,
      cell * 3,
    );
  };
  pdfFinder(0, 0);
  pdfFinder(matrix.size - 7, 0);
  pdfFinder(0, matrix.size - 7);
  if (ctaLabel) {
    page.drawRectangle({
      x: left,
      y: 792 - codeTop - drawSize - labelHeight,
      width: drawSize,
      height: labelHeight,
      color: ink,
    });
    page.drawText(ctaLabel, {
      x: left + drawSize / 2 - ctaLabel.length * 5,
      y: 792 - codeTop - drawSize - 28,
      size: 20,
      color: rgb(1, 1, 1),
    });
  }
  return pdf.save();
}

function CtaSelector({
  template,
  customLabel,
  onTemplateChange,
  onCustomLabelChange,
}: {
  template: CtaTemplate;
  customLabel: string;
  onTemplateChange: (value: CtaTemplate) => void;
  onCustomLabelChange: (value: string) => void;
}) {
  return (
    <div className="cta-control">
      <div className="cta-control-heading">
        <span>CTA frame</span>
        <small>Optional label stays outside the QR quiet zone.</small>
      </div>
      <select
        value={template}
        onChange={(event) =>
          onTemplateChange(event.target.value as CtaTemplate)
        }
        aria-label="CTA frame template"
      >
        <option value="NONE">None</option>
        <option value="SCAN_ME">Scan Me</option>
        <option value="OPEN_MENU">Open Menu</option>
        <option value="OPEN_FORM">Open Form</option>
        <option value="PAY_HERE">Pay Here</option>
        <option value="CUSTOM">Custom label</option>
      </select>
      {template === "CUSTOM" && (
        <input
          value={customLabel}
          onChange={(event) => onCustomLabelChange(event.target.value)}
          maxLength={32}
          placeholder="e.g. View portfolio"
          aria-label="Custom CTA label"
        />
      )}
    </div>
  );
}

function AuthPanel({
  onClose,
  onAuthenticated,
}: {
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}) {
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!authClient) {
      setError("Neon Auth is not configured for this build.");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const response =
        mode === "signup"
          ? await authClient.signUp.email({
              name: name.trim(),
              email: email.trim(),
              password,
            })
          : await authClient.signIn.email({ email: email.trim(), password });
      if (response.error)
        throw new Error(response.error.message || "Authentication failed.");
      const user = response.data?.user as AuthUser | undefined;
      if (user) onAuthenticated(user);
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Authentication failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="auth-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="auth-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
      >
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Neon Auth</span>
            <h2 id="auth-title">
              {mode === "signup"
                ? "Create your Quarry account"
                : "Welcome back"}
            </h2>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close authentication"
          >
            <Icon name="x" />
          </button>
        </div>
        <p className="muted">
          Save your workspace and manage codes across devices. Your QR links
          still work without an account.
        </p>
        <form className="auth-form" onSubmit={submit}>
          {mode === "signup" && (
            <label className="field">
              <span>Name</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                required
              />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              type="email"
              autoComplete="email"
              required
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              minLength={8}
              autoComplete={
                mode === "signup" ? "new-password" : "current-password"
              }
              required
            />
            <small>Use at least 8 characters.</small>
          </label>
          <button
            className="button button-primary button-wide"
            type="submit"
            disabled={busy}
          >
            {busy ? "Working…" : mode === "signup" ? "Sign up" : "Sign in"}
            <Icon name="arrow" size={16} />
          </button>
        </form>
        {error && (
          <div className="notice notice-error" role="alert">
            <Icon name="x" size={16} />
            {error}
          </div>
        )}
        <button
          className="auth-switch"
          onClick={() => {
            setMode(mode === "signup" ? "signin" : "signup");
            setError(undefined);
          }}
        >
          {mode === "signup"
            ? "Already have an account? Sign in"
            : "Need an account? Sign up"}
        </button>
      </section>
    </div>
  );
}

function ImageEditor({
  value,
  onClose,
  ctaLabel = "",
  styleConfig,
  onBlendChange,
  image,
  photoName,
  onImageChange,
}: {
  value: string;
  onClose: () => void;
  ctaLabel?: string;
  styleConfig: StylePresetConfig;
  onBlendChange: (patch: Partial<StylePresetConfig["blend"]>) => void;
  image: HTMLImageElement | null;
  photoName: string;
  onImageChange: (nextImage: HTMLImageElement | null, nextName: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { opacity, scale, offsetX, offsetY } = styleConfig.blend;
  const offset = useMemo(
    () => ({ x: offsetX, y: offsetY }),
    [offsetX, offsetY],
  );
  const [dragStart, setDragStart] = useState<{
    x: number;
    y: number;
    offset: Offset;
  }>();
  const [score, setScore] = useState(100);
  const [exportFormat, setExportFormat] = useState("PNG");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderComposite(
      canvas,
      value,
      image,
      opacity,
      scale,
      offset,
      true,
      ctaLabel,
      false,
      styleConfig,
    );
    setScore(scanScore(canvas, value));
  }, [value, image, opacity, scale, offset, ctaLabel, styleConfig]);

  function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const next = new Image();
      next.onload = () => onImageChange(next, file.name);
      next.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function pointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragStart({ x: event.clientX, y: event.clientY, offset });
  }

  function pointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!dragStart) return;
    onBlendChange({
      offsetX: Math.round(
        Math.max(-720, Math.min(720, dragStart.offset.x + event.clientX - dragStart.x)),
      ),
      offsetY: Math.round(
        Math.max(-720, Math.min(720, dragStart.offset.y + event.clientY - dragStart.y)),
      ),
    });
  }

  function exportPng(transparent = false) {
    const canvas = document.createElement("canvas");
    renderComposite(
      canvas,
      value,
      image,
      opacity,
      scale,
      offset,
      false,
      ctaLabel,
      transparent,
      styleConfig,
    );
    canvas.toBlob(
      (blob) =>
        blob &&
        downloadBlob(
          blob,
          transparent
            ? "quarry-custom-qr-transparent.png"
            : "quarry-custom-qr.png",
        ),
      "image/png",
    );
  }

  async function exportFile() {
    if (exportFormat === "PNG") exportPng();
    if (exportFormat === "TRANSPARENT_PNG") exportPng(true);
    if (exportFormat === "SVG")
      downloadBlob(
        new Blob(
          [buildSvg(value, image, opacity, scale, offset, ctaLabel, styleConfig)],
          {
            type: "image/svg+xml",
          },
        ),
        "quarry-custom-qr.svg",
      );
    if (exportFormat === "PDF")
      downloadBlob(
        new Blob(
          [
            (await buildPdf(
              value,
              image,
              opacity,
              scale,
              offset,
              ctaLabel,
              styleConfig,
            )) as BlobPart,
          ],
          { type: "application/pdf" },
        ),
        "quarry-custom-qr.pdf",
      );
  }

  return (
    <section className="editor-card" aria-label="Custom image QR editor">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">Custom composition</span>
          <h2>Blend an image</h2>
        </div>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Close image editor"
        >
          <Icon name="x" />
        </button>
      </div>
      <p className="muted">
        Your image sits behind the code. Finder patterns stay locked for
        reliable camera reads.
      </p>
      <label className="upload-mini">
        <Icon name="image" />
        <span>
          <strong>{photoName}</strong>
          <small>Choose a JPG, PNG, or WebP</small>
        </span>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={chooseImage}
        />
      </label>
      <div className="editor-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="editor-canvas"
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={() => setDragStart(undefined)}
          onPointerCancel={() => setDragStart(undefined)}
          aria-label="Drag the image inside the four by four grid"
        />
      </div>
      <div className="editor-controls">
        <label>
          <span>Image opacity</span>
          <input
            type="range"
            min="0"
            max="0.45"
            step="0.01"
            value={opacity}
            onChange={(event) =>
              onBlendChange({ opacity: Number(event.target.value) })
            }
          />
        </label>
        <label>
          <span>Image scale</span>
          <input
            type="range"
            min="0.7"
            max="2.4"
            step="0.05"
            value={scale}
            onChange={(event) =>
              onBlendChange({ scale: Number(event.target.value) })
            }
          />
        </label>
      </div>
      <div className="editor-footer">
        <div className="score-chip">
          <span className={score >= 90 ? "dot dot-good" : "dot dot-warn"} />
          {score}% scanability
        </div>
        <div className="export-actions">
          <select
            className="export-select"
            value={exportFormat}
            onChange={(event) => setExportFormat(event.target.value)}
            aria-label="Export format"
          >
            <option value="PNG">PNG</option>
            <option value="TRANSPARENT_PNG">Transparent PNG</option>
            <option value="SVG">SVG</option>
            <option value="PDF">PDF</option>
          </select>
          <button
            className="button button-primary"
            onClick={() => void exportFile()}
          >
            <Icon name="download" size={16} />
            Export
          </button>
        </div>
      </div>
      {score < 100 && (
        <button
          className="text-button"
          onClick={() => {
            onBlendChange({ opacity: 0.08, scale: 1, offsetX: 0, offsetY: 0 });
          }}
        >
          Auto-fix contrast <Icon name="arrow" size={14} />
        </button>
      )}
    </section>
  );
}

function Viewer({ slug }: { slug: string }) {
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
    if (!response.ok)
      throw new Error(data?.error?.message || "This QR code is not available.");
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

  if (error)
    return (
      <main className="viewer-page">
        <div className="viewer-card">
          <Brand compact />
          <div className="status-icon status-error">
            <Icon name="x" />
          </div>
          <h1>QR unavailable</h1>
          <p>{error}</p>
          <a className="button button-primary" href="/">
            Create a new QR <Icon name="arrow" />
          </a>
        </div>
      </main>
    );
  if (needsPin)
    return (
      <main className="viewer-page">
        <div className="viewer-card">
          <Brand compact />
          <div className="status-icon">
            <Icon name="lock" />
          </div>
          <span className="eyebrow">Private link</span>
          <h1>Enter the access PIN</h1>
          <p>
            This QR is protected. The PIN is never stored in the browser after
            this session.
          </p>
          <form onSubmit={unlock} className="unlock-form">
            <label htmlFor="viewer-pin">4–12 digit PIN</label>
            <input
              id="viewer-pin"
              inputMode="numeric"
              pattern="[0-9]{4,12}"
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              autoFocus
            />
            <button className="button button-primary" type="submit">
              Unlock <Icon name="arrow" />
            </button>
          </form>
          {error && <p className="error-text">{error}</p>}
        </div>
      </main>
    );
  if (!manifest)
    return (
      <main className="viewer-page">
        <div className="viewer-card loading-card">
          <Brand compact />
          <div className="spinner" />
          <p>Loading Quarry viewer…</p>
        </div>
      </main>
    );

  return (
    <main className="viewer-page">
      <div className="viewer-card viewer-content">
        <Brand compact />
        <span className="eyebrow">Quarry viewer</span>
        {manifest.kind !== "BIO" && (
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
        {manifest.kind === "TEXT" && (
          <p className="viewer-text">{manifest.text}</p>
        )}
        {manifest.kind === "URL" && (
          <div className="destination-card">
            <span className="label">Destination</span>
            <a href={manifest.url} target="_blank" rel="noreferrer">
              {manifest.url}
            </a>
            <a
              className="button button-primary"
              href={manifest.url}
              target="_blank"
              rel="noreferrer"
            >
              Open destination <Icon name="arrow" />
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

function MediaPreview({ media }: { media: NonNullable<Manifest["media"]> }) {
  if (media.mimeType.startsWith("image/"))
    return (
      <img className="viewer-media" src={media.url} alt={media.filename} />
    );
  if (media.mimeType === "application/pdf")
    return (
      <iframe className="viewer-pdf" src={media.url} title={media.filename} />
    );
  if (media.mimeType.startsWith("audio/"))
    return <audio className="viewer-audio" src={media.url} controls />;
  if (media.mimeType.startsWith("video/"))
    return <video className="viewer-video" src={media.url} controls />;
  return (
    <div className="destination-card">
      <span className="label">File ready</span>
      <p>{media.filename}</p>
      <a
        className="button button-primary"
        href={media.url}
        download={media.filename}
      >
        Download file <Icon name="download" />
      </a>
    </div>
  );
}

function BioMobilePreview({
  pageTitle,
  bio,
  themeColor,
  links,
  avatarUrl,
}: {
  pageTitle: string;
  bio: string;
  themeColor: string;
  links: BioLinkDraft[];
  avatarUrl?: string;
}) {
  return (
    <div className="bio-preview-shell">
      <div className="bio-preview-phone">
        <div className="bio-preview-notch" />
        <div
          className="bio-preview-screen"
          style={{ "--bio-color": themeColor } as CSSProperties}
        >
          {avatarUrl ? (
            <img className="bio-avatar" src={avatarUrl} alt="" />
          ) : (
            <div className="bio-avatar bio-avatar-fallback">Q</div>
          )}
          <strong>{pageTitle || "Your bio page"}</strong>
          <p>{bio || "A short introduction for the people you meet."}</p>
          <div className="bio-link-stack">
            {links.length ? (
              links.map((link) => (
                <span className="bio-link-button" key={link.id}>
                  {link.label || "Link label"}
                </span>
              ))
            ) : (
              <span className="bio-link-button bio-link-placeholder">
                Add your first link
              </span>
            )}
          </div>
          <small>quarry</small>
        </div>
      </div>
    </div>
  );
}

function BioViewer({ bio }: { bio: NonNullable<Manifest["bio"]> }) {
  return (
    <div
      className="bio-viewer"
      style={{ "--bio-color": bio.themeColor } as CSSProperties}
    >
      {bio.avatarUrl ? (
        <img
          className="bio-avatar bio-viewer-avatar"
          src={bio.avatarUrl}
          alt=""
        />
      ) : (
        <div className="bio-avatar bio-viewer-avatar bio-avatar-fallback">
          Q
        </div>
      )}
      <h1>{bio.pageTitle}</h1>
      {bio.bio && <p className="bio-viewer-copy">{bio.bio}</p>}
      <div className="bio-link-stack">
        {bio.links.map((link) => (
          <a
            className="bio-link-button"
            key={link.id || link.url}
            href={link.url}
            target="_blank"
            rel="noreferrer"
          >
            {link.label}
            <Icon name="arrow" size={15} />
          </a>
        ))}
      </div>
      <span className="bio-viewer-brand">Made with quarry</span>
    </div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <a className={`brand ${compact ? "brand-compact" : ""}`} href="/">
      <span className="brand-mark">Q</span>
      <span>quarry</span>
    </a>
  );
}

function Studio() {
  const [activeView, setActiveView] = useState<"studio" | "dashboard">("studio");
  const [mode, setMode] = useState<Mode>("URL");
  const [url, setUrl] = useState("");
  const [routingRules, setRoutingRules] = useState<RoutingRules | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [slugFeedback, setSlugFeedback] = useState<{
    tone: "good" | "bad" | "muted";
    text: string;
  }>();
  const [file, setFile] = useState<File>();
  const [vcard, setVcard] = useState<VCardFields>({
    fullName: "",
    phone: "",
    email: "",
    companyRole: "",
    website: "",
    linkedin: "",
  });
  const [whatsapp, setWhatsapp] = useState({
    countryCode: "91",
    phone: "",
    message: "",
  });
  const [bioPage, setBioPage] = useState({
    pageTitle: "",
    bio: "",
    avatarUrl: "",
    themeColor: "#8039DF",
  });
  const [bioLinks, setBioLinks] = useState<BioLinkDraft[]>([
    { id: "link-1", label: "", url: "" },
  ]);
  const [result, setResult] = useState<CreateResult>();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [styleConfig, setStyleConfig] =
    useState<StylePresetConfig>(defaultStyleConfig);
  const [blendImage, setBlendImage] = useState<HTMLImageElement | null>(null);
  const [blendPhotoName, setBlendPhotoName] = useState("No image selected");
  const [presets, setPresets] = useState<StylePreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>("");
  const [presetNameInput, setPresetNameInput] = useState("");
  const [presetBusy, setPresetBusy] = useState(false);
  const [presetNotice, setPresetNotice] = useState<{
    tone: "good" | "bad";
    text: string;
  }>();
  const [authOpen, setAuthOpen] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser>();

  useEffect(() => {
    void apiRequest<StylePreset[]>("/api/presets")
      .then(setPresets)
      .catch(() => undefined);
    void apiRequest<Folder[]>("/api/folders")
      .then(setFolders)
      .catch(() => undefined);
  }, [activeView]);

  useEffect(() => {
    if (!authClient) return;
    void authClient
      .getSession()
      .then((response) =>
        setAuthUser(response.data?.user as AuthUser | undefined),
      )
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const slug = customSlug.trim().toLowerCase();
    if (!slug) {
      setSlugFeedback(undefined);
      return;
    }
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
      slug.length < 3 ||
      slug.length > 40
    ) {
      setSlugFeedback({
        tone: "bad",
        text: "Use 3–40 lowercase letters, numbers, and hyphens.",
      });
      return;
    }
    setSlugFeedback({ tone: "muted", text: "Checking availability…" });
    const timer = window.setTimeout(() => {
      void fetch(
        `${API_BASE}/api/v1/qrs/check-slug?slug=${encodeURIComponent(slug)}`,
      )
        .then((response) => response.json())
        .then((data: { available: boolean; reason?: string }) =>
          setSlugFeedback(
            data.available
              ? { tone: "good", text: "Available" }
              : {
                  tone: "bad",
                  text:
                    data.reason === "reserved"
                      ? "Reserved Quarry route"
                      : "Already in use",
                },
          ),
        )
        .catch(() =>
          setSlugFeedback({ tone: "bad", text: "Availability check failed" }),
        );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [customSlug]);

  const vcardPayload = useMemo(() => buildVCard(vcard), [vcard]);
  const whatsappPayload = useMemo(
    () =>
      buildWhatsAppLink(whatsapp.countryCode, whatsapp.phone, whatsapp.message),
    [whatsapp],
  );
  const bioLinksValid =
    bioLinks.length > 0 &&
    bioLinks.every(
      (link) => link.label.trim() && /^https?:\/\//i.test(link.url.trim()),
    );
  const canCreate =
    (mode === "URL"
      ? /^https?:\/\//i.test(url)
      : mode === "MEDIA"
        ? Boolean(file)
        : mode === "VCARD"
          ? Boolean(
              vcard.fullName.trim() &&
                (vcard.phone.trim() ||
                  vcard.email.trim() ||
                  vcard.website.trim() ||
                  vcard.linkedin.trim()),
            )
          : mode === "WHATSAPP"
            ? whatsappPayload.replace("https://wa.me/", "").split("?")[0]
                .length >= 7
            : Boolean(bioPage.pageTitle.trim() && bioLinksValid)) &&
    (mode === "VCARD" ||
      mode === "WHATSAPP" ||
      !customSlug ||
      slugFeedback?.tone === "good");
  const ctaLabel = ctaLabelFor(
    styleConfig.frameStyle,
    styleConfig.customCtaLabel,
  );
  const resultLabel = useMemo(() => {
    if (result?.kind === "MEDIA") return "Media QR";
    if (result?.kind === "VCARD") return "vCard QR";
    if (result?.kind === "WHATSAPP") return "WhatsApp QR";
    if (result?.kind === "BIO") return "Multi-Link QR";
    return "URL QR";
  }, [result]);

  function applyPreset(presetId: string) {
    setSelectedPresetId(presetId);
    setPresetNotice(undefined);
    if (!presetId) {
      setStyleConfig(defaultStyleConfig);
      return;
    }
    const preset = presets.find((item) => item.id === presetId);
    if (!preset) return;
    setStyleConfig({
      ...defaultStyleConfig,
      ...preset.config,
      blend: {
        ...defaultStyleConfig.blend,
        ...(preset.config.blend || {}),
      },
    });
    setPresetNotice({ tone: "good", text: `Applied "${preset.name}".` });
  }

  async function saveCurrentPreset() {
    const trimmed = presetNameInput.trim();
    if (!trimmed) {
      setPresetNotice({ tone: "bad", text: "Enter a preset name first." });
      return;
    }
    setPresetBusy(true);
    setPresetNotice(undefined);
    try {
      const created = await apiRequest<StylePreset>("/api/presets", {
        method: "POST",
        body: JSON.stringify({
          name: trimmed,
          config: styleConfig,
        }),
      });
      setPresets((current) => [...current, created]);
      setSelectedPresetId(created.id);
      setPresetNameInput("");
      setPresetNotice({ tone: "good", text: `Saved preset "${created.name}".` });
    } catch (cause) {
      setPresetNotice({
        tone: "bad",
        text: cause instanceof Error ? cause.message : "Could not save preset.",
      });
    } finally {
      setPresetBusy(false);
    }
  }

  async function deleteSelectedPreset() {
    if (!selectedPresetId) return;
    setPresetBusy(true);
    setPresetNotice(undefined);
    try {
      await apiRequest(`/api/presets/${encodeURIComponent(selectedPresetId)}`, {
        method: "DELETE",
      });
      setPresets((current) =>
        current.filter((item) => item.id !== selectedPresetId),
      );
      setSelectedPresetId("");
      setPresetNotice({ tone: "good", text: "Preset deleted." });
    } catch (cause) {
      setPresetNotice({
        tone: "bad",
        text:
          cause instanceof Error ? cause.message : "Could not delete preset.",
      });
    } finally {
      setPresetBusy(false);
    }
  }

  async function saveCreatedSchedule() {
    if (!result || result.kind !== "URL") return;
    setSavingSchedule(true);
    setError(undefined);
    try {
      const normalized =
        routingRules && routingRules.rules.length > 0
          ? {
              timezone: routingRules.timezone,
              rules: routingRules.rules.map((rule) => ({
                ...rule,
                targetUrl: rule.targetUrl.trim(),
              })),
            }
          : null;
      await apiRequest(`/api/v1/qrs/${encodeURIComponent(result.id)}/routing-rules`, {
        method: "PATCH",
        body: JSON.stringify({ routingRules: normalized }),
      });
      setMessage("Updated scheduled redirects for this QR.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save scheduled redirects.",
      );
    } finally {
      setSavingSchedule(false);
    }
  }

  function updateBioLink(id: string, field: "label" | "url", value: string) {
    setBioLinks((current) =>
      current.map((link) =>
        link.id === id ? { ...link, [field]: value } : link,
      ),
    );
  }

  function moveBioLink(index: number, direction: -1 | 1) {
    setBioLinks((current) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= current.length) return current;
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
  }

  function addBioLink() {
    setBioLinks((current) => [
      ...current,
      { id: `link-${Date.now()}`, label: "", url: "" },
    ]);
  }

  function removeBioLink(id: string) {
    setBioLinks((current) => current.filter((link) => link.id !== id));
  }

  function selectMode(nextMode: Mode) {
    setMode(nextMode);
    setError(undefined);
    setMessage(undefined);
    setResult(undefined);
    setEditorOpen(false);
  }

  async function createQr() {
    if (!canCreate) return;
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    setResult(undefined);
    setEditorOpen(false);
    try {
      if (mode === "VCARD" || mode === "WHATSAPP") {
        const qrCodeText = mode === "VCARD" ? vcardPayload : whatsappPayload;
        setResult({
          id: `client-${Date.now()}`,
          slug: "",
          kind: mode,
          title: title.trim() || null,
          publicUrl: null,
          qrCodeText,
        });
        setMessage(
          `${mode === "VCARD" ? "vCard" : "WhatsApp"} QR ready. It is encoded locally in this browser.`,
        );
        return;
      }
      let body: Record<string, unknown> = {
        kind: mode,
        title: title.trim() || undefined,
        customSlug: customSlug.trim() || undefined,
        folderId: selectedFolderId || undefined,
      };
      if (mode === "URL") {
        if (routingRules && routingRules.rules.length > 0) {
          for (let i = 0; i < routingRules.rules.length; i += 1) {
            const rule = routingRules.rules[i];
            if (!/^https?:\/\//i.test(rule.targetUrl.trim())) {
              throw new Error(
                `Schedule window ${i + 1}: enter a valid http(s) target URL.`,
              );
            }
          }
        }
        body = {
          ...body,
          url: url.trim(),
          routingRules:
            routingRules && routingRules.rules.length > 0
              ? {
                  timezone: routingRules.timezone,
                  rules: routingRules.rules.map((rule) => ({
                    ...rule,
                    targetUrl: rule.targetUrl.trim(),
                  })),
                }
              : undefined,
        };
      }
      if (mode === "BIO") {
        body = {
          ...body,
          pageTitle: bioPage.pageTitle.trim(),
          bio: bioPage.bio.trim() || undefined,
          avatarUrl: bioPage.avatarUrl.trim() || undefined,
          themeColor: bioPage.themeColor,
          links: bioLinks.map(({ id, label, url: linkUrl }) => ({
            id,
            label: label.trim(),
            url: linkUrl.trim(),
          })),
        };
      }
      if (mode === "MEDIA" && file) {
        const plan = await apiRequest<UploadPlan>("/api/v1/uploads", {
          method: "POST",
          body: JSON.stringify({
            filename: file.name,
            mimeType: file.type || "application/octet-stream",
            bytes: file.size,
          }),
        });
        const uploadResponse = await fetch(plan.uploadUrl, {
          method: plan.headers ? "PUT" : "PUT",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!uploadResponse.ok)
          throw new Error("The file upload was rejected by storage.");
        await apiRequest(`/api/v1/uploads/${plan.uploadId}/complete`, {
          method: "POST",
          body: JSON.stringify({}),
        });
        body = { ...body, uploadId: plan.uploadId };
      }
      const created = await apiRequest<CreateResult>("/api/v1/qrs", {
        method: "POST",
        body: JSON.stringify(body),
      });
      setResult(created);
      setMessage(
        "QR created. Save the management token before leaving this page.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to create this QR.",
      );
    } finally {
      setBusy(false);
    }
  }

  function copyValue(value: string) {
    void navigator.clipboard
      .writeText(value)
      .then(() => setMessage("Copied to clipboard."));
  }

  return (
    <main className="app-shell">
      <aside className="side-rail">
        <Brand />
        <nav className="side-nav" aria-label="Primary">
          <button
            type="button"
            className={`nav-item ${activeView === "studio" ? "active" : ""}`}
            onClick={() => setActiveView("studio")}
          >
            <Icon name="plus" />
            <span>Create QR</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeView === "dashboard" ? "active" : ""}`}
            onClick={() => setActiveView("dashboard")}
          >
            <Icon name="grid" />
            <span>My QRs &amp; Folders</span>
          </button>
        </nav>
        <div className="rail-note">
          <span className="rail-note-dot" />
          <div>
            <strong>Account-free studio</strong>
            <p>Your management token is shown once after creation.</p>
          </div>
        </div>
      </aside>
      <section className="workspace">
        <header className="topbar">
          <div className="mobile-brand">
            <Brand compact />
          </div>
          <div className="breadcrumbs">
            <span>Workspace</span>
            <Icon name="chevron" size={14} />
            <strong>
              {activeView === "studio" ? "New QR" : "My QRs & Folders"}
            </strong>
          </div>
          <div className="mobile-view-switch" role="navigation" aria-label="Mobile views">
            <button
              type="button"
              className={`mobile-view-tab ${activeView === "studio" ? "active" : ""}`}
              onClick={() => setActiveView("studio")}
            >
              Create QR
            </button>
            <button
              type="button"
              className={`mobile-view-tab ${activeView === "dashboard" ? "active" : ""}`}
              onClick={() => setActiveView("dashboard")}
            >
              My QRs
            </button>
          </div>
          <div className="topbar-actions">
            <span className="secure-label">
              <Icon name="lock" size={14} />
              Private by default
            </span>
            {authUser ? (
              <button
                className="account-pill"
                onClick={() =>
                  void authClient?.signOut().then(() => setAuthUser(undefined))
                }
              >
                <span className="account-avatar">
                  {(authUser.name || authUser.email).slice(0, 1).toUpperCase()}
                </span>
                {authUser.email}
                <span className="account-signout">Sign out</span>
              </button>
            ) : (
              <button
                className="button button-secondary auth-trigger"
                onClick={() => setAuthOpen(true)}
              >
                <Icon name="lock" size={14} />
                Sign up
              </button>
            )}
          </div>
        </header>
        <div className="workspace-content">
          {activeView === "dashboard" ? (
            <MyQrsDashboard onCreateQr={() => setActiveView("studio")} />
          ) : (
            <>
              <div className="workspace-heading">
            <div>
              <h1>Create a code that travels well.</h1>
              <p>
                Shorten a destination, host a file, then verify the result
                before you share it.
              </p>
            </div>
            <div className="heading-badge">
              <span className="dot dot-good" />
              ECC level H
            </div>
          </div>
          <div className="studio-grid">
            <section className="composer-panel panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Source</span>
                  <h2>What should this QR open?</h2>
                </div>
                <span className="step-count">01 / 03</span>
              </div>
              <div className="mode-tabs">
                <button
                  className={mode === "URL" ? "mode-tab active" : "mode-tab"}
                  onClick={() => selectMode("URL")}
                >
                  <Icon name="globe" size={16} />
                  URL
                </button>
                <button
                  className={mode === "MEDIA" ? "mode-tab active" : "mode-tab"}
                  onClick={() => selectMode("MEDIA")}
                >
                  <Icon name="file" size={16} />
                  File
                </button>
                <button
                  className={mode === "VCARD" ? "mode-tab active" : "mode-tab"}
                  onClick={() => selectMode("VCARD")}
                >
                  <Icon name="scan" size={16} />
                  vCard
                </button>
                <button
                  className={
                    mode === "WHATSAPP" ? "mode-tab active" : "mode-tab"
                  }
                  onClick={() => selectMode("WHATSAPP")}
                >
                  <Icon name="spark" size={16} />
                  WhatsApp
                </button>
                <button
                  className={mode === "BIO" ? "mode-tab active" : "mode-tab"}
                  onClick={() => selectMode("BIO")}
                >
                  <Icon name="grid" size={16} />
                  Multi-Link
                </button>
              </div>
              {mode === "URL" ? (
                <div className="source-fields">
                  <label className="field">
                    <span>Destination URL</span>
                    <input
                      value={url}
                      onChange={(event) => setUrl(event.target.value)}
                      placeholder="https://example.com/your-page"
                      type="url"
                      autoComplete="url"
                    />
                    <small>
                      Quarry creates a clean redirect URL you can update later.
                    </small>
                  </label>
                  <ScheduleRedirectsEditor
                    value={routingRules}
                    onChange={setRoutingRules}
                    defaultUrl={url.trim() || undefined}
                    onSave={
                      result?.kind === "URL"
                        ? () => void saveCreatedSchedule()
                        : undefined
                    }
                    saving={savingSchedule}
                    saveLabel="Update schedule"
                  />
                </div>
              ) : mode === "MEDIA" ? (
                <label className="drop-zone">
                  <input
                    type="file"
                    accept={ACCEPTED_MEDIA}
                    onChange={(event) => setFile(event.target.files?.[0])}
                  />
                  <Icon name="upload" size={22} />
                  <strong>
                    {file ? file.name : "Drop a document or image here"}
                  </strong>
                  <small>
                    {file
                      ? `${(file.size / 1024 / 1024).toFixed(2)} MB · ${file.type || "file"}`
                      : "PDF, DOCX, JPG, PNG, WebP, or TXT · up to 500 MB"}
                  </small>
                  <span className="drop-link">Choose file</span>
                </label>
              ) : mode === "VCARD" ? (
                <div className="source-fields">
                  <label className="field">
                    <span>Full name</span>
                    <input
                      value={vcard.fullName}
                      onChange={(event) =>
                        setVcard((current) => ({
                          ...current,
                          fullName: event.target.value,
                        }))
                      }
                      placeholder="Ada Lovelace"
                      autoComplete="name"
                    />
                  </label>
                  <div className="field-grid">
                    <label className="field">
                      <span>Phone</span>
                      <input
                        value={vcard.phone}
                        onChange={(event) =>
                          setVcard((current) => ({
                            ...current,
                            phone: event.target.value,
                          }))
                        }
                        placeholder="+91 98765 43210"
                        type="tel"
                        autoComplete="tel"
                      />
                    </label>
                    <label className="field">
                      <span>Email</span>
                      <input
                        value={vcard.email}
                        onChange={(event) =>
                          setVcard((current) => ({
                            ...current,
                            email: event.target.value,
                          }))
                        }
                        placeholder="hello@example.com"
                        type="email"
                        autoComplete="email"
                      />
                    </label>
                  </div>
                  <label className="field">
                    <span>
                      Company / role <em>optional</em>
                    </span>
                    <input
                      value={vcard.companyRole}
                      onChange={(event) =>
                        setVcard((current) => ({
                          ...current,
                          companyRole: event.target.value,
                        }))
                      }
                      placeholder="Quarry, Founder"
                    />
                  </label>
                  <div className="field-grid">
                    <label className="field">
                      <span>
                        Website <em>optional</em>
                      </span>
                      <input
                        value={vcard.website}
                        onChange={(event) =>
                          setVcard((current) => ({
                            ...current,
                            website: event.target.value,
                          }))
                        }
                        placeholder="https://example.com"
                        type="url"
                      />
                    </label>
                    <label className="field">
                      <span>
                        LinkedIn <em>optional</em>
                      </span>
                      <input
                        value={vcard.linkedin}
                        onChange={(event) =>
                          setVcard((current) => ({
                            ...current,
                            linkedin: event.target.value,
                          }))
                        }
                        placeholder="https://linkedin.com/in/you"
                        type="url"
                      />
                    </label>
                  </div>
                  <small className="field-note">
                    Encodes a standard vCard 3.0 contact card locally for native
                    Save to Contacts prompts.
                  </small>
                </div>
              ) : mode === "WHATSAPP" ? (
                <div className="source-fields">
                  <div className="field-grid whatsapp-grid">
                    <label className="field">
                      <span>Country code</span>
                      <input
                        value={whatsapp.countryCode}
                        onChange={(event) =>
                          setWhatsapp((current) => ({
                            ...current,
                            countryCode: event.target.value,
                          }))
                        }
                        placeholder="91"
                        inputMode="tel"
                      />
                    </label>
                    <label className="field">
                      <span>Phone number</span>
                      <input
                        value={whatsapp.phone}
                        onChange={(event) =>
                          setWhatsapp((current) => ({
                            ...current,
                            phone: event.target.value,
                          }))
                        }
                        placeholder="98765 43210"
                        type="tel"
                        inputMode="tel"
                      />
                    </label>
                  </div>
                  <label className="field">
                    <span>
                      Pre-filled message <em>optional</em>
                    </span>
                    <textarea
                      value={whatsapp.message}
                      onChange={(event) =>
                        setWhatsapp((current) => ({
                          ...current,
                          message: event.target.value,
                        }))
                      }
                      placeholder="Hello! I found you through Quarry."
                      rows={4}
                      maxLength={1000}
                    />
                  </label>
                  <div className="payload-preview">
                    <span>Live link preview</span>
                    <code>{whatsappPayload}</code>
                  </div>
                </div>
              ) : (
                <div className="source-fields bio-editor">
                  <label className="field">
                    <span>Page title</span>
                    <input
                      value={bioPage.pageTitle}
                      onChange={(event) =>
                        setBioPage((current) => ({
                          ...current,
                          pageTitle: event.target.value,
                        }))
                      }
                      placeholder="Mohan Web"
                      maxLength={120}
                    />
                  </label>
                  <label className="field">
                    <span>
                      Short bio <em>optional</em>
                    </span>
                    <textarea
                      value={bioPage.bio}
                      onChange={(event) =>
                        setBioPage((current) => ({
                          ...current,
                          bio: event.target.value,
                        }))
                      }
                      placeholder="Designer, builder, and occasional writer."
                      rows={3}
                      maxLength={280}
                    />
                  </label>
                  <div className="field-grid">
                    <label className="field">
                      <span>
                        Avatar URL <em>optional</em>
                      </span>
                      <input
                        value={bioPage.avatarUrl}
                        onChange={(event) =>
                          setBioPage((current) => ({
                            ...current,
                            avatarUrl: event.target.value,
                          }))
                        }
                        placeholder="https://..."
                        type="url"
                      />
                    </label>
                    <label className="field">
                      <span>Theme color</span>
                      <input
                        className="color-input"
                        value={bioPage.themeColor}
                        onChange={(event) =>
                          setBioPage((current) => ({
                            ...current,
                            themeColor: event.target.value,
                          }))
                        }
                        type="color"
                        aria-label="Bio page theme color"
                      />
                    </label>
                  </div>
                  <div className="bio-links-heading">
                    <div>
                      <span>Links and buttons</span>
                      <small>Keep them short and easy to tap.</small>
                    </div>
                    <button
                      className="button button-secondary compact-button"
                      type="button"
                      onClick={addBioLink}
                    >
                      <Icon name="plus" size={15} /> Add link
                    </button>
                  </div>
                  <div className="bio-link-editor-list">
                    {bioLinks.map((link, index) => (
                      <div className="bio-link-editor" key={link.id}>
                        <div className="bio-link-editor-fields">
                          <input
                            value={link.label}
                            onChange={(event) =>
                              updateBioLink(
                                link.id,
                                "label",
                                event.target.value,
                              )
                            }
                            placeholder="Button label"
                            aria-label={`Link ${index + 1} label`}
                            maxLength={80}
                          />
                          <input
                            value={link.url}
                            onChange={(event) =>
                              updateBioLink(link.id, "url", event.target.value)
                            }
                            placeholder="https://example.com"
                            aria-label={`Link ${index + 1} URL`}
                            type="url"
                          />
                        </div>
                        <div className="bio-link-editor-actions">
                          <button
                            className="icon-button"
                            type="button"
                            onClick={() => moveBioLink(index, -1)}
                            disabled={index === 0}
                            aria-label={`Move link ${index + 1} up`}
                          >
                            <Icon name="chevron" size={15} />
                          </button>
                          <button
                            className="icon-button"
                            type="button"
                            onClick={() => moveBioLink(index, 1)}
                            disabled={index === bioLinks.length - 1}
                            aria-label={`Move link ${index + 1} down`}
                          >
                            <Icon name="chevron" size={15} />
                          </button>
                          <button
                            className="icon-button danger-button"
                            type="button"
                            onClick={() => removeBioLink(link.id)}
                            disabled={bioLinks.length === 1}
                            aria-label={`Remove link ${index + 1}`}
                          >
                            <Icon name="x" size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <label className="field">
                <span>
                  Internal title <em>optional</em>
                </span>
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder={
                    mode === "URL"
                      ? "Campaign landing page"
                      : mode === "MEDIA"
                        ? "Project brief"
                        : mode === "BIO"
                          ? "Creator profile"
                          : mode === "VCARD"
                            ? "Contact card"
                            : "WhatsApp contact"
                  }
                  maxLength={120}
                />
              </label>
              {mode !== "VCARD" && mode !== "WHATSAPP" && (
                <>
                  <label className="field slug-field">
                    <span>
                      Custom branded slug <em>optional</em>
                    </span>
                    <div className="slug-input">
                      <span>quarry.app/q/</span>
                      <input
                        value={customSlug}
                        onChange={(event) =>
                          setCustomSlug(event.target.value.toLowerCase())
                        }
                        placeholder="your-brand"
                        maxLength={40}
                      />
                    </div>
                    {slugFeedback && (
                      <small className={`slug-feedback ${slugFeedback.tone}`}>
                        {slugFeedback.text}
                      </small>
                    )}
                  </label>
                  <label className="field">
                    <span>
                      Campaign folder <em>optional</em>
                    </span>
                    <select
                      value={selectedFolderId}
                      onChange={(event) =>
                        setSelectedFolderId(event.target.value)
                      }
                      aria-label="Campaign folder"
                    >
                      <option value="">Uncategorized</option>
                      {folders.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <div className="composer-footer">
                <div className="privacy-inline">
                  <Icon name="lock" size={15} />
                  <span>No login required</span>
                </div>
                <button
                  className="button button-primary button-wide"
                  onClick={createQr}
                  disabled={!canCreate || busy}
                >
                  {busy ? (
                    <>
                      <span className="button-spinner" />
                      Creating…
                    </>
                  ) : (
                    <>
                      Create QR <Icon name="arrow" size={16} />
                    </>
                  )}
                </button>
              </div>
              {error && (
                <div className="notice notice-error" role="alert">
                  <Icon name="x" size={16} />
                  {error}
                </div>
              )}
              {message && (
                <div className="notice notice-success" role="status">
                  <Icon name="check" size={16} />
                  {message}
                </div>
              )}
            </section>
            <section className="craft-panel panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">Composer</span>
                  <h2>
                    {result ? "Tune the visual layer" : "Your design tools"}
                  </h2>
                </div>
                <span className="step-count">02 / 03</span>
              </div>
              {result ? (
                <>
                  <div className="result-summary">
                    <div className="result-icon">
                      <Icon
                        name={
                          result.kind === "MEDIA"
                            ? "file"
                            : result.kind === "BIO"
                              ? "grid"
                              : result.kind === "VCARD"
                                ? "scan"
                                : "globe"
                        }
                      />
                    </div>
                    <div>
                      <strong>{resultLabel}</strong>
                      <span>{result.publicUrl || result.qrCodeText}</span>
                    </div>
                  </div>
                  <CtaSelector
                    template={styleConfig.frameStyle}
                    customLabel={styleConfig.customCtaLabel}
                    onTemplateChange={(frameStyle) =>
                      setStyleConfig((current) => ({ ...current, frameStyle }))
                    }
                    onCustomLabelChange={(customCtaLabel) =>
                      setStyleConfig((current) => ({
                        ...current,
                        customCtaLabel,
                      }))
                    }
                  />
                  <button
                    className="design-tool"
                    onClick={() => setEditorOpen(true)}
                  >
                    <span className="tool-icon">
                      <Icon name="image" />
                    </span>
                    <span>
                      <strong>Blend a custom image</strong>
                      <small>
                        Drag, scale, and check your four-by-four composition.
                      </small>
                    </span>
                    <Icon name="arrow" size={16} />
                  </button>
                  <div className="qr-details">
                    <span>
                      <Icon name="check" size={14} />
                      Finder patterns locked
                    </span>
                    <span>
                      <Icon name="check" size={14} />
                      ECC H protection
                    </span>
                    <span>
                      <Icon name="check" size={14} />
                      Mobile-first export
                    </span>
                  </div>
                  {editorOpen && (
                    <ImageEditor
                      value={result.qrCodeText}
                      onClose={() => setEditorOpen(false)}
                      ctaLabel={ctaLabel}
                      styleConfig={styleConfig}
                      onBlendChange={(patch) =>
                        setStyleConfig((current) => ({
                          ...current,
                          blend: { ...current.blend, ...patch },
                        }))
                      }
                      image={blendImage}
                      photoName={blendPhotoName}
                      onImageChange={(nextImage, nextName) => {
                        setBlendImage(nextImage);
                        setBlendPhotoName(nextName);
                      }}
                    />
                  )}
                </>
              ) : mode === "BIO" ? (
                <div className="bio-editor-preview">
                  <div className="bio-preview-heading">
                    <span className="eyebrow">Mobile preview</span>
                    <small>Updates as you build</small>
                  </div>
                  <BioMobilePreview
                    pageTitle={bioPage.pageTitle}
                    bio={bioPage.bio}
                    themeColor={bioPage.themeColor}
                    avatarUrl={bioPage.avatarUrl}
                    links={bioLinks}
                  />
                </div>
              ) : (
                <div className="empty-craft">
                  <div className="empty-craft-icon">
                    <Icon name="spark" size={24} />
                  </div>
                  <h3>Make it yours after the first scan</h3>
                  <p>
                    Start with a standard, high-contrast QR. Then add an image
                    layer without touching the data modules.
                  </p>
                  <div className="tool-list">
                    <span>
                      <Icon name="scan" size={16} />
                      Stress-test in browser
                    </span>
                    <span>
                      <Icon name="download" size={16} />
                      Export PNG or SVG
                    </span>
                    <span>
                      <Icon name="image" size={16} />
                      Photo blend with guardrails
                    </span>
                  </div>
                </div>
              )}
            </section>
            <aside className="preview-panel">
              <div className="preview-top">
                <div>
                  <span className="eyebrow">Live preview</span>
                  <h2>Scan target</h2>
                </div>
                <span className="preview-status">
                  <span className="dot dot-good" />
                  ready
                </span>
              </div>
              <div className="preview-card">
                {result ? (
                  <StandardQr
                    value={result.qrCodeText}
                    ctaLabel={ctaLabel}
                    styleConfig={styleConfig}
                    blendImage={blendImage}
                  />
                ) : (
                  <div className="preview-placeholder">
                    <div className="placeholder-grid">
                      <span />
                      <span />
                      <span />
                      <span />
                    </div>
                    <p>Your QR appears here after creation.</p>
                  </div>
                )}
              </div>
              <div className="preset-box">
                <div className="preset-box-head">
                  <span className="label">Style Presets</span>
                  {selectedPresetId && (
                    <button
                      type="button"
                      className="preset-delete-btn"
                      onClick={() => void deleteSelectedPreset()}
                      disabled={presetBusy}
                    >
                      Delete
                    </button>
                  )}
                </div>
                <select
                  className="preset-select"
                  value={selectedPresetId}
                  onChange={(event) => applyPreset(event.target.value)}
                  aria-label="Style Presets"
                >
                  <option value="">Default Quarry</option>
                  {presets.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name}
                    </option>
                  ))}
                </select>
                <div className="preset-style-row">
                  <label className="preset-color-field">
                    <span>Ink</span>
                    <input
                      type="color"
                      value={styleConfig.darkColor}
                      onChange={(event) =>
                        setStyleConfig((current) => ({
                          ...current,
                          darkColor: event.target.value,
                        }))
                      }
                      aria-label="QR ink color"
                    />
                  </label>
                  <label className="preset-color-field">
                    <span>Paper</span>
                    <input
                      type="color"
                      value={styleConfig.lightColor}
                      onChange={(event) =>
                        setStyleConfig((current) => ({
                          ...current,
                          lightColor: event.target.value,
                        }))
                      }
                      aria-label="QR background color"
                    />
                  </label>
                  <div className="preset-dot-toggle" role="group" aria-label="Dot style">
                    <button
                      type="button"
                      className={styleConfig.dotStyle === "square" ? "active" : ""}
                      onClick={() =>
                        setStyleConfig((current) => ({
                          ...current,
                          dotStyle: "square",
                        }))
                      }
                    >
                      Square
                    </button>
                    <button
                      type="button"
                      className={styleConfig.dotStyle === "dot" ? "active" : ""}
                      onClick={() =>
                        setStyleConfig((current) => ({
                          ...current,
                          dotStyle: "dot",
                        }))
                      }
                    >
                      Dots
                    </button>
                  </div>
                </div>
                <div className="preset-save-row">
                  <input
                    value={presetNameInput}
                    onChange={(event) => setPresetNameInput(event.target.value)}
                    placeholder="New preset name…"
                    maxLength={80}
                    aria-label="New preset name"
                  />
                  <button
                    type="button"
                    className="preset-save-btn"
                    onClick={() => void saveCurrentPreset()}
                    disabled={presetBusy}
                  >
                    Save
                  </button>
                </div>
                {presetNotice && (
                  <p
                    className={`preset-notice ${presetNotice.tone === "bad" ? "bad" : "good"}`}
                    role="status"
                  >
                    {presetNotice.text}
                  </p>
                )}
              </div>
              {result && (
                <>
                  <div className="preview-destination">
                    <span className="label">Encoded payload</span>
                    <strong>{result.publicUrl || result.qrCodeText}</strong>
                    <button
                      className="copy-button"
                      onClick={() => copyValue(result.qrCodeText)}
                      aria-label="Copy QR payload"
                    >
                      <Icon name="copy" size={16} />
                    </button>
                  </div>
                  <div className="preview-actions">
                    <button
                      className="button button-secondary"
                      onClick={() =>
                        copyValue(result.publicUrl || result.qrCodeText)
                      }
                    >
                      <Icon name="copy" size={16} />
                      Copy link
                    </button>
                    {result.publicUrl ? (
                      <a
                        className="button button-primary"
                        href={`/q/${result.slug}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open viewer <Icon name="arrow" size={16} />
                      </a>
                    ) : (
                      <span className="preview-local-note">
                        Encoded locally
                      </span>
                    )}
                  </div>
                  {result.manageToken && (
                    <div className="token-note">
                      <Icon name="lock" size={14} />
                      <span>
                        <strong>One-time management token</strong>
                        <code>{result.manageToken}</code>
                        <button
                          onClick={() => copyValue(result.manageToken || "")}
                        >
                          Copy token
                        </button>
                      </span>
                    </div>
                  )}
                </>
              )}
            </aside>
          </div>
          </>
          )}
        </div>
        {authOpen && (
          <AuthPanel
            onClose={() => setAuthOpen(false)}
            onAuthenticated={setAuthUser}
          />
        )}
      </section>
    </main>
  );
}

export function App() {
  const match = window.location.pathname.match(/^\/q\/([^/]+)$/);
  return match ? <Viewer slug={decodeURIComponent(match[1])} /> : <Studio />;
}
