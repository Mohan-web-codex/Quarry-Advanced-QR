import { defaultStyleConfig, type StylePresetConfig } from "./api";

export type QrTemplateItem = {
  id: string;
  name: string;
  description: string;
  accentBg: string;
  suggestedMode?: "URL" | "VCARD" | "BIO" | "MEDIA" | "WHATSAPP";
  sampleText: string;
  artworkKind?: "heart" | "cake" | "gradient";
  styleConfig: StylePresetConfig;
};

export const QR_TEMPLATES: QrTemplateItem[] = [
  {
    id: "heart",
    name: "Heart",
    description: "Warm rose palette with rounded modules and centered heart emblem.",
    accentBg: "#ffd5c9",
    suggestedMode: "URL",
    sampleText: "https://quarry.app/q/love-note",
    artworkKind: "heart",
    styleConfig: {
      ...defaultStyleConfig,
      darkColor: "#be185d",
      lightColor: "#fff5f7",
      dotStyle: "rounded",
      frameStyle: "CUSTOM",
      customCtaLabel: "With Love",
      imageMode: "blend",
      blend: { opacity: 0.24, scale: 1.0, offsetX: 0, offsetY: 0 },
    },
  },
  {
    id: "birthday-cake",
    name: "Birthday Cake",
    description: "Celebration dots over soft pastel cake illustration for invites & gifts.",
    accentBg: "#ffe97a",
    suggestedMode: "URL",
    sampleText: "https://quarry.app/q/bday-rsvp",
    artworkKind: "cake",
    styleConfig: {
      ...defaultStyleConfig,
      darkColor: "#9a3412",
      lightColor: "#fffdf2",
      dotStyle: "dot",
      frameStyle: "CUSTOM",
      customCtaLabel: "You're Invited",
      imageMode: "blend",
      blend: { opacity: 0.16, scale: 1.0, offsetX: 0, offsetY: 0 },
    },
  },
  {
    id: "cafe-menu",
    name: "Café Menu",
    description: "Espresso ink on cream paper with crisp Open Menu bottom banner.",
    accentBg: "#ffe97a",
    suggestedMode: "URL",
    sampleText: "https://quarry.app/q/luna-menu",
    styleConfig: {
      ...defaultStyleConfig,
      darkColor: "#14171f",
      lightColor: "#fffdf2",
      dotStyle: "square",
      frameStyle: "OPEN_MENU",
      customCtaLabel: "",
      imageMode: "blend",
    },
  },
  {
    id: "visiting-card",
    name: "Visiting Card",
    description: "Soft periwinkle tint tailored for digital vCard contact sharing.",
    accentBg: "#e0daff",
    suggestedMode: "VCARD",
    sampleText: "BEGIN:VCARD\nVERSION:3.0\nFN:Aisha Khan\nORG:Cafe Luna\nEND:VCARD",
    styleConfig: {
      ...defaultStyleConfig,
      darkColor: "#14171f",
      lightColor: "#f7f5ff",
      dotStyle: "rounded",
      frameStyle: "CUSTOM",
      customCtaLabel: "Save Contact",
      imageMode: "blend",
    },
  },
  {
    id: "event-invite",
    name: "Event Invite",
    description: "Cobalt dot matrix built for posters, passes, and RSVP cards.",
    accentBg: "#d3e4ff",
    suggestedMode: "URL",
    sampleText: "https://quarry.app/q/launch-night",
    styleConfig: {
      ...defaultStyleConfig,
      darkColor: "#1e1b4b",
      lightColor: "#ffffff",
      dotStyle: "dot",
      frameStyle: "CUSTOM",
      customCtaLabel: "RSVP Here",
      imageMode: "blend",
    },
  },
  {
    id: "minimal-dark",
    name: "Minimal Dark",
    description: "Pure black-on-white high-contrast code rated 100 for tough lighting.",
    accentBg: "#f0f2f9",
    suggestedMode: "URL",
    sampleText: "https://quarry.app/q/minimal",
    styleConfig: {
      ...defaultStyleConfig,
      darkColor: "#14171f",
      lightColor: "#ffffff",
      dotStyle: "square",
      frameStyle: "NONE",
      customCtaLabel: "",
      imageMode: "blend",
    },
  },
  {
    id: "gradient-brand",
    name: "Gradient Brand",
    description: "Form-a-QR pixel-color mode turning rich emerald gradient art into the code.",
    accentBg: "#c4efe0",
    suggestedMode: "URL",
    sampleText: "https://quarry.app/q/brand-drop",
    artworkKind: "gradient",
    styleConfig: {
      ...defaultStyleConfig,
      darkColor: "#0f766e",
      lightColor: "#ffffff",
      dotStyle: "rounded",
      frameStyle: "SCAN_ME",
      customCtaLabel: "",
      imageMode: "form",
      pixelColor: { veilOpacity: 0.62, darkMultiplier: 0.28 },
      blend: { opacity: 0.24, scale: 1.0, offsetX: 0, offsetY: 0 },
    },
  },
];

export function createTemplateArtworkImage(
  kind: NonNullable<QrTemplateItem["artworkKind"]>,
): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 400;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const img = new Image();
      resolve(img);
      return;
    }

    if (kind === "heart") {
      const grad = ctx.createLinearGradient(0, 0, 400, 400);
      grad.addColorStop(0, "#ffe4ec");
      grad.addColorStop(1, "#ffc2d4");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 400, 400);

      ctx.fillStyle = "#e11d48";
      ctx.beginPath();
      ctx.moveTo(200, 310);
      ctx.bezierCurveTo(95, 240, 70, 155, 130, 110);
      ctx.bezierCurveTo(168, 82, 200, 118, 200, 142);
      ctx.bezierCurveTo(200, 118, 232, 82, 270, 110);
      ctx.bezierCurveTo(330, 155, 305, 240, 200, 310);
      ctx.fill();
    } else if (kind === "cake") {
      const grad = ctx.createLinearGradient(0, 0, 0, 400);
      grad.addColorStop(0, "#fff4cc");
      grad.addColorStop(1, "#ffd5b8");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 400, 400);

      // Cake base
      ctx.fillStyle = "#f97316";
      ctx.fillRect(100, 210, 200, 95);
      // Frosting layer
      ctx.fillStyle = "#fb7185";
      ctx.fillRect(122, 162, 156, 52);
      // Candles
      ctx.fillStyle = "#14171f";
      ctx.fillRect(160, 112, 14, 50);
      ctx.fillRect(193, 102, 14, 60);
      ctx.fillRect(226, 112, 14, 50);
      // Flames
      ctx.fillStyle = "#eab308";
      for (const fx of [167, 200, 233]) {
        ctx.beginPath();
        ctx.arc(fx, 96, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const grad = ctx.createLinearGradient(0, 0, 400, 400);
      grad.addColorStop(0, "#0f766e");
      grad.addColorStop(0.5, "#3b82f6");
      grad.addColorStop(1, "#5a4bf2");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 400, 400);

      ctx.fillStyle = "rgba(255, 233, 122, 0.72)";
      ctx.beginPath();
      ctx.arc(285, 115, 78, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(196, 239, 224, 0.55)";
      ctx.beginPath();
      ctx.arc(115, 290, 95, 0, Math.PI * 2);
      ctx.fill();
    }

    const img = new Image();
    img.onload = () => resolve(img);
    img.src = canvas.toDataURL("image/png");
  });
}
