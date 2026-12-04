import QRCode from "qrcode";
import jsQR from "jsqr";
import { PDFDocument, rgb } from "pdf-lib";
import { defaultStyleConfig, type StylePresetConfig } from "./api";

export type Offset = { x: number; y: number };
export type Matrix = { size: number; data: Uint8Array };

export function qrMatrix(value: string): Matrix {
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

export function renderComposite(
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

export function scanScore(source: HTMLCanvasElement, expected?: string): number {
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

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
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

export function buildSvg(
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

export async function buildPdf(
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

export async function renderPngBlob(
  value: string,
  ctaLabel: string,
  styleConfig: StylePresetConfig = defaultStyleConfig,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  renderComposite(
    canvas,
    value,
    null,
    styleConfig.blend.opacity,
    styleConfig.blend.scale,
    { x: styleConfig.blend.offsetX, y: styleConfig.blend.offsetY },
    false,
    ctaLabel,
    false,
    styleConfig,
  );
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode QR PNG"));
    }, "image/png");
  });
}
