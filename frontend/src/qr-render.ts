import QRCode from "qrcode";
import jsQR from "jsqr";
import { defaultStyleConfig, type StylePresetConfig } from "./api";

export type Offset = { x: number; y: number };
export type Matrix = { size: number; data: Uint8Array };

export type QrGeometry = {
  width: number;
  height: number;
  framePad: number;
  ctaHeight: number;
  boxX: number;
  boxY: number;
  boxSize: number;
  quiet: number;
  cell: number;
  codeLeft: number;
  codeTop: number;
  codeSize: number;
  bannerTop: number;
  bannerHeight: number;
};

export function qrMatrix(value: string): Matrix {
  const qr = QRCode.create(value || " ", { errorCorrectionLevel: "H" }) as unknown as {
    modules: Matrix;
  };
  return qr.modules;
}

export function computeQrGeometry(
  outputWidth: number,
  moduleCount: number,
  hasCta: boolean,
): QrGeometry {
  const quiet = 4;
  const width = Math.max(120, Math.round(outputWidth));
  if (!hasCta) {
    const cell = width / (moduleCount + quiet * 2);
    const codeLeft = quiet * cell;
    const codeSize = moduleCount * cell;
    return {
      width,
      height: width,
      framePad: 0,
      ctaHeight: 0,
      boxX: 0,
      boxY: 0,
      boxSize: width,
      quiet,
      cell,
      codeLeft,
      codeTop: codeLeft,
      codeSize,
      bannerTop: width,
      bannerHeight: 0,
    };
  }

  const framePad = Math.round(width * 0.045);
  const ctaHeight = Math.round(width * 0.15);
  const height = width + ctaHeight;
  const boxX = framePad;
  const boxY = framePad;
  const boxSize = width - framePad * 2;
  const cell = boxSize / (moduleCount + quiet * 2);
  const codeLeft = boxX + quiet * cell;
  const codeTop = boxY + quiet * cell;
  const codeSize = moduleCount * cell;
  const bannerTop = boxY + boxSize;
  const bannerHeight = height - bannerTop;

  return {
    width,
    height,
    framePad,
    ctaHeight,
    boxX,
    boxY,
    boxSize,
    quiet,
    cell,
    codeLeft,
    codeTop,
    codeSize,
    bannerTop,
    bannerHeight,
  };
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : "14171f";
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function relativeLuminance(r: number, g: number, b: number): number {
  const linear = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function hexLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return relativeLuminance(r, g, b);
}

export function colorContrastRatio(hexA: string, hexB: string): number {
  const lumA = hexLuminance(hexA);
  const lumB = hexLuminance(hexB);
  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

export function contrastTextColor(bgHex: string): string {
  return hexLuminance(bgHex) > 0.42 ? "#14171f" : "#ffffff";
}

function readableBannerTextColor(bgHex: string): string {
  return contrastTextColor(bgHex);
}

function hexToUnitRgb(hex: string): [number, number, number] {
  const [r, g, b] = parseHexRgb(hex);
  return [r / 255, g / 255, b / 255];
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

function addRoundedRectSubpath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  addRoundedRectSubpath(ctx, x, y, w, h, r);
}

function drawFinder(
  ctx: CanvasRenderingContext2D,
  cell: number,
  codeLeft: number,
  codeTop: number,
  fx: number,
  fy: number,
  ink = "#14171f",
  paper = "#ffffff",
  transparentPaper = false,
) {
  const baseLeft = codeLeft + fx * cell;
  const baseTop = codeTop + fy * cell;
  if (!transparentPaper) {
    ctx.fillStyle = paper;
    ctx.fillRect(baseLeft - cell, baseTop - cell, cell * 8, cell * 8);
  }
  ctx.fillStyle = ink;
  if (transparentPaper) {
    ctx.beginPath();
    ctx.rect(baseLeft, baseTop, cell * 7, cell * 7);
    ctx.rect(baseLeft + cell, baseTop + cell, cell * 5, cell * 5);
    ctx.fill("evenodd");
  } else {
    ctx.fillRect(baseLeft, baseTop, cell * 7, cell * 7);
    ctx.fillStyle = paper;
    ctx.fillRect(baseLeft + cell, baseTop + cell, cell * 5, cell * 5);
  }
  ctx.fillStyle = ink;
  ctx.fillRect(baseLeft + cell * 2, baseTop + cell * 2, cell * 3, cell * 3);
}

function computeImagePlacement(
  imageWidth: number,
  imageHeight: number,
  codeSize: number,
  scale: number,
  offset: Offset,
) {
  const ratio = codeSize / 720;
  const cover = Math.max(codeSize / imageWidth, codeSize / imageHeight) * scale;
  const width = imageWidth * cover;
  const height = imageHeight * cover;
  const x = (codeSize - width) / 2 + offset.x * ratio;
  const y = (codeSize - height) / 2 + offset.y * ratio;
  return { x, y, width, height };
}

function sampleFormGrid(
  image: HTMLImageElement,
  moduleCount: number,
  scale: number,
  offset: Offset,
): Uint8ClampedArray | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = moduleCount;
  c.height = moduleCount;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, moduleCount, moduleCount);
  const { x, y, width, height } = computeImagePlacement(
    image.naturalWidth || image.width,
    image.naturalHeight || image.height,
    moduleCount,
    scale,
    offset,
  );
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, x, y, width, height);
  return ctx.getImageData(0, 0, moduleCount, moduleCount).data;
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
  outputWidth = 720,
) {
  const effectiveTransparent = Boolean(transparent || styleConfig.transparentBg);
  const matrix = qrMatrix(value);
  const g = computeQrGeometry(outputWidth, matrix.size, Boolean(ctaLabel));
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  canvas.width = g.width;
  canvas.height = g.height;
  ctx.clearRect(0, 0, g.width, g.height);

  if (ctaLabel) {
    ctx.fillStyle = styleConfig.darkColor;
    if (effectiveTransparent) {
      ctx.beginPath();
      addRoundedRectSubpath(ctx, 0, 0, g.width, g.height, g.width * 0.055);
      // Cut out inner QR box so background remains transparent when exported
      addRoundedRectSubpath(ctx, g.boxX, g.boxY, g.boxSize, g.boxSize, g.width * 0.03);
      ctx.fill("evenodd");
    } else {
      drawRoundedRectPath(ctx, 0, 0, g.width, g.height, g.width * 0.055);
      ctx.fill();
      ctx.fillStyle = styleConfig.lightColor;
      drawRoundedRectPath(ctx, g.boxX, g.boxY, g.boxSize, g.boxSize, g.width * 0.03);
      ctx.fill();
    }

    ctx.fillStyle = readableBannerTextColor(styleConfig.darkColor);
    const fontSize = Math.round(g.width * 0.058);
    ctx.font = `800 ${fontSize}px "Bricolage Grotesque", "DM Sans", -apple-system, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(ctaLabel, g.width / 2, g.bannerTop + g.bannerHeight / 2);
  } else if (!effectiveTransparent) {
    ctx.fillStyle = styleConfig.lightColor;
    ctx.fillRect(0, 0, g.width, g.height);
  }

  const hasImage = Boolean(image?.complete && image.naturalWidth > 0);
  const isFormMode = hasImage && styleConfig.imageMode === "form";
  const veilOpacity = styleConfig.pixelColor?.veilOpacity ?? 0.62;
  const darkMult = styleConfig.pixelColor?.darkMultiplier ?? 0.28;
  let formCols: Uint8ClampedArray | null = null;

  if (hasImage && image) {
    const placement = computeImagePlacement(
      image.naturalWidth,
      image.naturalHeight,
      g.codeSize,
      scale,
      offset,
    );
    ctx.save();
    drawRoundedRectPath(
      ctx,
      g.codeLeft,
      g.codeTop,
      g.codeSize,
      g.codeSize,
      isFormMode ? g.cell * 0.4 : 0,
    );
    ctx.clip();
    ctx.globalAlpha = isFormMode ? 1 : opacity;
    ctx.drawImage(
      image,
      g.codeLeft + placement.x,
      g.codeTop + placement.y,
      placement.width,
      placement.height,
    );
    if (isFormMode) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgba(255, 255, 255, ${veilOpacity})`;
      ctx.fillRect(g.codeLeft, g.codeTop, g.codeSize, g.codeSize);
      formCols = sampleFormGrid(image, matrix.size, scale, offset);
    }
    ctx.restore();
  }

  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (isFinderArea(row, col, matrix.size)) continue;
      if (!matrix.data[row * matrix.size + col]) continue;

      const px = g.codeLeft + col * g.cell;
      const py = g.codeTop + row * g.cell;

      if (isFormMode && formCols) {
        const idx = (row * matrix.size + col) * 4;
        const r = Math.round(formCols[idx] * darkMult);
        const gr = Math.round(formCols[idx + 1] * darkMult);
        const b = Math.round(formCols[idx + 2] * darkMult);
        ctx.fillStyle = `rgb(${r}, ${gr}, ${b})`;
        drawRoundedRectPath(
          ctx,
          px + g.cell * 0.04,
          py + g.cell * 0.04,
          g.cell * 0.92,
          g.cell * 0.92,
          g.cell * 0.3,
        );
        ctx.fill();
        continue;
      }

      ctx.fillStyle = styleConfig.darkColor;
      if (styleConfig.dotStyle === "dot") {
        ctx.beginPath();
        ctx.arc(
          px + g.cell * 0.5,
          py + g.cell * 0.5,
          g.cell * 0.47,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      } else if (styleConfig.dotStyle === "rounded") {
        drawRoundedRectPath(
          ctx,
          px + 0.1,
          py + 0.1,
          g.cell + 0.25,
          g.cell + 0.25,
          g.cell * 0.32,
        );
        ctx.fill();
      } else {
        ctx.fillRect(px, py, Math.ceil(g.cell), Math.ceil(g.cell));
      }
    }
  }

  const transparentFinders = effectiveTransparent && !hasImage;
  const finderPaper = styleConfig.lightColor;
  drawFinder(
    ctx,
    g.cell,
    g.codeLeft,
    g.codeTop,
    0,
    0,
    styleConfig.darkColor,
    finderPaper,
    transparentFinders,
  );
  drawFinder(
    ctx,
    g.cell,
    g.codeLeft,
    g.codeTop,
    matrix.size - 7,
    0,
    styleConfig.darkColor,
    finderPaper,
    transparentFinders,
  );
  drawFinder(
    ctx,
    g.cell,
    g.codeLeft,
    g.codeTop,
    0,
    matrix.size - 7,
    styleConfig.darkColor,
    finderPaper,
    transparentFinders,
  );

  if (showGrid) {
    ctx.save();
    ctx.strokeStyle = "rgba(90, 75, 242, 0.38)";
    ctx.lineWidth = Math.max(1, g.width / 480);
    ctx.setLineDash([4, 4]);
    for (let index = 1; index < 4; index += 1) {
      const vx = g.codeLeft + (g.codeSize * index) / 4;
      const hy = g.codeTop + (g.codeSize * index) / 4;
      ctx.beginPath();
      ctx.moveTo(vx, g.codeTop);
      ctx.lineTo(vx, g.codeTop + g.codeSize);
      ctx.moveTo(g.codeLeft, hy);
      ctx.lineTo(g.codeLeft + g.codeSize, hy);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }
}

export function scanScore(
  source: HTMLCanvasElement,
  expected?: string,
  styleConfig: StylePresetConfig = defaultStyleConfig,
  isFormMode = false,
): number {
  const tests = [
    { width: source.width, filter: "none" },
    { width: 420, filter: "brightness(.74) blur(.55px)" },
    { width: 260, filter: "brightness(.84)" },
  ];
  let passed = 0;
  for (const test of tests) {
    const canvas = document.createElement("canvas");
    const ratio = source.height / Math.max(1, source.width);
    canvas.width = test.width;
    canvas.height = Math.round(test.width * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    // Composite over white paper so transparent QR backgrounds are evaluated accurately
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.filter = test.filter;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    ctx.filter = "none";
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const decoded = jsQR(image.data, image.width, image.height);
    if (decoded && (!expected || decoded.data === expected)) passed += 1;
  }

  const effectiveBg = styleConfig.transparentBg ? "#ffffff" : styleConfig.lightColor;
  const fgLum = hexLuminance(styleConfig.darkColor);
  const bgLum = hexLuminance(effectiveBg);
  const contrast = colorContrastRatio(styleConfig.darkColor, effectiveBg);

  let score = 100;

  if (passed === 0) {
    score = 18;
  } else if (passed === 1) {
    score = 48;
  } else if (passed === 2) {
    score = 76;
  }

  // Continuous contrast adjustment
  if (contrast < 7) {
    score -= Math.max(0, (7 - contrast) * 6.5);
  }
  if (contrast < 3.5) {
    score -= (3.5 - contrast) * 14;
  }
  if (fgLum > bgLum) {
    score -= 18;
  }

  if (isFormMode) {
    const veil = styleConfig.pixelColor?.veilOpacity ?? 0.62;
    const darkMult = styleConfig.pixelColor?.darkMultiplier ?? 0.28;
    const estLight = relativeLuminance(
      255 * veil + 140 * (1 - veil),
      255 * veil + 140 * (1 - veil),
      255 * veil + 140 * (1 - veil),
    );
    const estDark = relativeLuminance(140 * darkMult, 140 * darkMult, 140 * darkMult);
    const formContrast = (estLight + 0.05) / (estDark + 0.05);
    if (formContrast < 4.5) {
      score -= (4.5 - formContrast) * 9;
    } else {
      score -= 4;
    }
  } else if (styleConfig.blend.opacity > 0.12) {
    score -= (styleConfig.blend.opacity - 0.12) * 32;
  }

  if (styleConfig.dotStyle === "dot") {
    score -= 4;
  } else if (styleConfig.dotStyle === "rounded") {
    score -= 1;
  }

  return Math.max(4, Math.min(100, Math.round(score)));
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function imageToEmbeddableDataUrl(image: HTMLImageElement): string {
  if (image.src.startsWith("data:image/png") || image.src.startsWith("data:image/jpeg")) {
    return image.src;
  }
  if (typeof document === "undefined") return image.src;
  const c = document.createElement("canvas");
  c.width = image.naturalWidth || image.width;
  c.height = image.naturalHeight || image.height;
  const ctx = c.getContext("2d");
  if (!ctx) return image.src;
  ctx.drawImage(image, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

function svgFinder(
  cell: number,
  codeLeft: number,
  codeTop: number,
  fx: number,
  fy: number,
  ink = "#14171f",
  paper = "#ffffff",
  transparentPaper = false,
): string {
  const left = codeLeft + fx * cell;
  const top = codeTop + fy * cell;
  if (transparentPaper) {
    return [
      `<path fill-rule="evenodd" fill="${ink}" d="M${left} ${top}h${cell * 7}v${cell * 7}h-${cell * 7}zM${left + cell} ${top + cell}v${cell * 5}h${cell * 5}v-${cell * 5}z"/>`,
      `<rect x="${left + cell * 2}" y="${top + cell * 2}" width="${cell * 3}" height="${cell * 3}" fill="${ink}"/>`,
    ].join("");
  }
  return [
    `<rect x="${left - cell}" y="${top - cell}" width="${cell * 8}" height="${cell * 8}" fill="${paper}"/>`,
    `<rect x="${left}" y="${top}" width="${cell * 7}" height="${cell * 7}" fill="${ink}"/>`,
    `<rect x="${left + cell}" y="${top + cell}" width="${cell * 5}" height="${cell * 5}" fill="${paper}"/>`,
    `<rect x="${left + cell * 2}" y="${top + cell * 2}" width="${cell * 3}" height="${cell * 3}" fill="${ink}"/>`,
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
  transparent = false,
  outputWidth = 720,
): string {
  const effectiveTransparent = Boolean(transparent || styleConfig.transparentBg);
  const matrix = qrMatrix(value);
  const g = computeQrGeometry(outputWidth, matrix.size, Boolean(ctaLabel));
  const hasImage = Boolean(image?.complete && image.naturalWidth > 0);
  const isFormMode = hasImage && styleConfig.imageMode === "form";
  const veilOpacity = styleConfig.pixelColor?.veilOpacity ?? 0.62;
  const darkMult = styleConfig.pixelColor?.darkMultiplier ?? 0.28;
  const formCols =
    isFormMode && image
      ? sampleFormGrid(image, matrix.size, scale, offset)
      : null;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${g.width}" height="${g.height}" viewBox="0 0 ${g.width} ${g.height}" shape-rendering="${styleConfig.dotStyle === "square" ? "crispEdges" : "geometricPrecision"}">`,
  ];

  const clipId = "quarry-qr-img-clip";
  const clipRx = isFormMode ? (g.cell * 0.4).toFixed(2) : "0";
  if (hasImage) {
    parts.push(
      `<defs><clipPath id="${clipId}"><rect x="${g.codeLeft.toFixed(2)}" y="${g.codeTop.toFixed(2)}" width="${g.codeSize.toFixed(2)}" height="${g.codeSize.toFixed(2)}" rx="${clipRx}"/></clipPath></defs>`,
    );
  }

  if (ctaLabel) {
    const outerRx = (g.width * 0.055).toFixed(2);
    const innerRx = (g.width * 0.03).toFixed(2);
    if (effectiveTransparent) {
      const ir = Number(innerRx);
      const iw = (g.boxSize - ir * 2).toFixed(2);
      parts.push(
        `<path fill-rule="evenodd" fill="${styleConfig.darkColor}" d="M${outerRx} 0h${(g.width - Number(outerRx) * 2).toFixed(2)}a${outerRx} ${outerRx} 0 0 1 ${outerRx} ${outerRx}v${(g.height - Number(outerRx) * 2).toFixed(2)}a${outerRx} ${outerRx} 0 0 1 -${outerRx} ${outerRx}h-${(g.width - Number(outerRx) * 2).toFixed(2)}a${outerRx} ${outerRx} 0 0 1 -${outerRx} -${outerRx}v-${(g.height - Number(outerRx) * 2).toFixed(2)}a${outerRx} ${outerRx} 0 0 1 ${outerRx} -${outerRx}z M${(g.boxX + ir).toFixed(2)} ${g.boxY}h${iw}a${innerRx} ${innerRx} 0 0 1 ${innerRx} ${innerRx}v${iw}a${innerRx} ${innerRx} 0 0 1 -${innerRx} ${innerRx}h-${iw}a${innerRx} ${innerRx} 0 0 1 -${innerRx} -${innerRx}v-${iw}a${innerRx} ${innerRx} 0 0 1 ${innerRx} -${innerRx}z"/>`,
      );
    } else {
      parts.push(
        `<rect width="${g.width}" height="${g.height}" rx="${outerRx}" fill="${styleConfig.darkColor}"/>`,
        `<rect x="${g.boxX}" y="${g.boxY}" width="${g.boxSize}" height="${g.boxSize}" rx="${innerRx}" fill="${styleConfig.lightColor}"/>`,
      );
    }
    const fontSize = Math.round(g.width * 0.058);
    const textColor = readableBannerTextColor(styleConfig.darkColor);
    parts.push(
      `<text x="${g.width / 2}" y="${(g.bannerTop + g.bannerHeight / 2).toFixed(2)}" fill="${textColor}" font-family="Bricolage Grotesque, DM Sans, Arial, sans-serif" font-size="${fontSize}" font-weight="800" text-anchor="middle" dominant-baseline="central">${escapeXml(ctaLabel)}</text>`,
    );
  } else if (!effectiveTransparent) {
    parts.push(
      `<rect width="${g.width}" height="${g.height}" fill="${styleConfig.lightColor}"/>`,
    );
  }

  if (hasImage && image) {
    const placement = computeImagePlacement(
      image.naturalWidth,
      image.naturalHeight,
      g.codeSize,
      scale,
      offset,
    );
    const dataSrc = escapeXml(imageToEmbeddableDataUrl(image));
    parts.push(`<g clip-path="url(#${clipId})">`);
    parts.push(
      `<image href="${dataSrc}" x="${(g.codeLeft + placement.x).toFixed(2)}" y="${(g.codeTop + placement.y).toFixed(2)}" width="${placement.width.toFixed(2)}" height="${placement.height.toFixed(2)}" opacity="${isFormMode ? 1 : opacity}" preserveAspectRatio="none"/>`,
    );
    if (isFormMode) {
      parts.push(
        `<rect x="${g.codeLeft.toFixed(2)}" y="${g.codeTop.toFixed(2)}" width="${g.codeSize.toFixed(2)}" height="${g.codeSize.toFixed(2)}" fill="#ffffff" opacity="${veilOpacity}"/>`,
      );
    }
    parts.push("</g>");
  }

  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (isFinderArea(row, col, matrix.size)) continue;
      if (!matrix.data[row * matrix.size + col]) continue;

      const px = g.codeLeft + col * g.cell;
      const py = g.codeTop + row * g.cell;

      if (isFormMode && formCols) {
        const idx = (row * matrix.size + col) * 4;
        const r = Math.round(formCols[idx] * darkMult);
        const gr = Math.round(formCols[idx + 1] * darkMult);
        const b = Math.round(formCols[idx + 2] * darkMult);
        parts.push(
          `<rect x="${(px + g.cell * 0.04).toFixed(2)}" y="${(py + g.cell * 0.04).toFixed(2)}" width="${(g.cell * 0.92).toFixed(2)}" height="${(g.cell * 0.92).toFixed(2)}" rx="${(g.cell * 0.3).toFixed(2)}" fill="rgb(${r},${gr},${b})"/>`,
        );
        continue;
      }

      if (styleConfig.dotStyle === "dot") {
        parts.push(
          `<circle cx="${(px + g.cell * 0.5).toFixed(2)}" cy="${(py + g.cell * 0.5).toFixed(2)}" r="${(g.cell * 0.47).toFixed(2)}" fill="${styleConfig.darkColor}"/>`,
        );
      } else if (styleConfig.dotStyle === "rounded") {
        parts.push(
          `<rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${(g.cell + 0.25).toFixed(2)}" height="${(g.cell + 0.25).toFixed(2)}" rx="${(g.cell * 0.32).toFixed(2)}" fill="${styleConfig.darkColor}"/>`,
        );
      } else {
        parts.push(
          `<rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${(g.cell + 0.15).toFixed(2)}" height="${(g.cell + 0.15).toFixed(2)}" fill="${styleConfig.darkColor}"/>`,
        );
      }
    }
  }

  const transparentFinders = effectiveTransparent && !hasImage;
  parts.push(
    svgFinder(
      g.cell,
      g.codeLeft,
      g.codeTop,
      0,
      0,
      styleConfig.darkColor,
      styleConfig.lightColor,
      transparentFinders,
    ),
    svgFinder(
      g.cell,
      g.codeLeft,
      g.codeTop,
      matrix.size - 7,
      0,
      styleConfig.darkColor,
      styleConfig.lightColor,
      transparentFinders,
    ),
    svgFinder(
      g.cell,
      g.codeLeft,
      g.codeTop,
      0,
      matrix.size - 7,
      styleConfig.darkColor,
      styleConfig.lightColor,
      transparentFinders,
    ),
  );

  parts.push("</svg>");
  return parts.join("");
}

function renderClippedImageToPngDataUrl(
  image: HTMLImageElement,
  scale: number,
  offset: Offset,
  isFormMode: boolean,
  veilOpacity: number,
  targetPixels = 1024,
): string {
  const c = document.createElement("canvas");
  c.width = targetPixels;
  c.height = targetPixels;
  const ctx = c.getContext("2d");
  if (!ctx) return image.src;
  const placement = computeImagePlacement(
    image.naturalWidth || image.width,
    image.naturalHeight || image.height,
    targetPixels,
    scale,
    offset,
  );
  ctx.clearRect(0, 0, targetPixels, targetPixels);
  ctx.drawImage(
    image,
    placement.x,
    placement.y,
    placement.width,
    placement.height,
  );
  if (isFormMode) {
    ctx.fillStyle = `rgba(255, 255, 255, ${veilOpacity})`;
    ctx.fillRect(0, 0, targetPixels, targetPixels);
  }
  return c.toDataURL("image/png");
}

function roundedRectSvgPath(width: number, height: number, radius: number): string {
  const r = Math.min(radius, width / 2, height / 2);
  const w = width - r * 2;
  const h = height - r * 2;
  return `M ${r.toFixed(3)} 0 H ${(r + w).toFixed(3)} A ${r.toFixed(3)} ${r.toFixed(3)} 0 0 1 ${width.toFixed(3)} ${r.toFixed(3)} V ${(r + h).toFixed(3)} A ${r.toFixed(3)} ${r.toFixed(3)} 0 0 1 ${(r + w).toFixed(3)} ${height.toFixed(3)} H ${r.toFixed(3)} A ${r.toFixed(3)} ${r.toFixed(3)} 0 0 1 0 ${(r + h).toFixed(3)} V ${r.toFixed(3)} A ${r.toFixed(3)} ${r.toFixed(3)} 0 0 1 ${r.toFixed(3)} 0 Z`;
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
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const matrix = qrMatrix(value);

  const drawWidth = 480;
  const g = computeQrGeometry(drawWidth, matrix.size, Boolean(ctaLabel));
  const originLeft = (612 - g.width) / 2;
  const originTop = 120;

  const effectivePaperHex = styleConfig.transparentBg ? "#ffffff" : styleConfig.lightColor;
  const [pr, pg, pb] = hexToUnitRgb(effectivePaperHex);
  const [ir, ig, ib] = hexToUnitRgb(styleConfig.darkColor);
  const paper = rgb(pr, pg, pb);
  const ink = rgb(ir, ig, ib);

  page.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: paper });

  const rect = (
    x: number,
    y: number,
    width: number,
    height: number,
    color = ink,
  ) =>
    page.drawRectangle({
      x: originLeft + x,
      y: 792 - (originTop + y + height),
      width,
      height,
      color,
    });

  if (ctaLabel) {
    rect(0, 0, g.width, g.height, ink);
    rect(g.boxX, g.boxY, g.boxSize, g.boxSize, paper);
  }

  const hasImage = Boolean(image?.complete && image.naturalWidth > 0);
  const isFormMode = hasImage && styleConfig.imageMode === "form";
  const veilOpacity = styleConfig.pixelColor?.veilOpacity ?? 0.62;
  const darkMult = styleConfig.pixelColor?.darkMultiplier ?? 0.28;
  let formCols: Uint8ClampedArray | null = null;

  if (hasImage && image) {
    // Render image clipped & offset into a clean PNG buffer so WebP/SVG/blob sources never crash embedPng
    // and image scales/crops accurately in PDF points without bleeding past the QR square.
    const clippedPngDataUrl = renderClippedImageToPngDataUrl(
      image,
      scale,
      offset,
      isFormMode,
      veilOpacity,
      1024,
    );
    const embedded = await pdf.embedPng(clippedPngDataUrl);
    page.drawImage(embedded, {
      x: originLeft + g.codeLeft,
      y: 792 - (originTop + g.codeTop + g.codeSize),
      width: g.codeSize,
      height: g.codeSize,
      opacity: isFormMode ? 1 : opacity,
    });
    if (isFormMode) {
      formCols = sampleFormGrid(image, matrix.size, scale, offset);
    }
  }

  const roundedDotSvg =
    styleConfig.dotStyle === "rounded"
      ? roundedRectSvgPath(g.cell + 0.14, g.cell + 0.14, g.cell * 0.32)
      : "";
  const formDotSvg = isFormMode
    ? roundedRectSvgPath(g.cell * 0.92, g.cell * 0.92, g.cell * 0.3)
    : "";

  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (isFinderArea(row, col, matrix.size)) continue;
      if (!matrix.data[row * matrix.size + col]) continue;

      const px = g.codeLeft + col * g.cell;
      const py = g.codeTop + row * g.cell;

      if (isFormMode && formCols) {
        const idx = (row * matrix.size + col) * 4;
        const r = Math.round(formCols[idx] * darkMult) / 255;
        const gr = Math.round(formCols[idx + 1] * darkMult) / 255;
        const b = Math.round(formCols[idx + 2] * darkMult) / 255;
        page.drawSvgPath(formDotSvg, {
          x: originLeft + px + g.cell * 0.04,
          y: 792 - (originTop + py + g.cell * 0.04),
          color: rgb(r, gr, b),
          borderWidth: 0,
        });
        continue;
      }

      if (styleConfig.dotStyle === "dot") {
        page.drawCircle({
          x: originLeft + px + g.cell * 0.5,
          y: 792 - (originTop + py + g.cell * 0.5),
          size: g.cell * 0.47,
          color: ink,
        });
      } else if (styleConfig.dotStyle === "rounded") {
        page.drawSvgPath(roundedDotSvg, {
          x: originLeft + px,
          y: 792 - (originTop + py),
          color: ink,
          borderWidth: 0,
        });
      } else {
        rect(px, py, g.cell + 0.12, g.cell + 0.12, ink);
      }
    }
  }

  const pdfFinder = (fx: number, fy: number) => {
    const left = g.codeLeft + fx * g.cell;
    const top = g.codeTop + fy * g.cell;
    rect(left - g.cell, top - g.cell, g.cell * 8, g.cell * 8, paper);
    rect(left, top, g.cell * 7, g.cell * 7, ink);
    rect(left + g.cell, top + g.cell, g.cell * 5, g.cell * 5, paper);
    rect(left + g.cell * 2, top + g.cell * 2, g.cell * 3, g.cell * 3, ink);
  };
  pdfFinder(0, 0);
  pdfFinder(matrix.size - 7, 0);
  pdfFinder(0, matrix.size - 7);

  if (ctaLabel) {
    const fontSize = Math.round(g.width * 0.056);
    const textWidth = font.widthOfTextAtSize(ctaLabel, fontSize);
    const [tr, tg, tb] = hexToUnitRgb(readableBannerTextColor(styleConfig.darkColor));
    const textColor = rgb(tr, tg, tb);
    page.drawText(ctaLabel, {
      x: originLeft + (g.width - textWidth) / 2,
      y: 792 - (originTop + g.bannerTop + g.bannerHeight / 2 + fontSize * 0.34),
      size: fontSize,
      font,
      color: textColor,
    });
  }

  return pdf.save();
}

export async function renderPngBlob(
  value: string,
  ctaLabel: string,
  styleConfig: StylePresetConfig = defaultStyleConfig,
  image: HTMLImageElement | null = null,
  transparent = Boolean(styleConfig.transparentBg),
  outputWidth = 1024,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  renderComposite(
    canvas,
    value,
    image,
    styleConfig.blend.opacity,
    styleConfig.blend.scale,
    { x: styleConfig.blend.offsetX, y: styleConfig.blend.offsetY },
    false,
    ctaLabel,
    transparent,
    styleConfig,
    outputWidth,
  );
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode QR PNG"));
    }, "image/png");
  });
}
