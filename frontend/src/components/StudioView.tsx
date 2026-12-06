import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
} from "react";
import {
  API_BASE,
  apiRequest,
  ctaLabelFor,
  defaultStyleConfig,
  getManageToken,
  inferMediaMimeType,
  saveManageToken,
  type CtaTemplate,
  type DashboardQr,
  type Folder,
  type RoutingRules,
  type StylePreset,
  type StylePresetConfig,
} from "../api";
import {
  buildVCard,
  buildWhatsAppLink,
  parseVCardText,
  type VCardFields,
} from "../formats";
import {
  buildPdf,
  buildSvg,
  contrastTextColor,
  downloadBlob,
  renderComposite,
  renderPngBlob,
  scanScore,
} from "../qr-render";
import { createTemplateArtworkImage, QR_TEMPLATES } from "../templates";
import { CropWidget } from "./CropWidget";
import { Icon } from "./Icons";
import { ScheduleRedirectsEditor } from "./ScheduleRedirectsEditor";

export type StudioTab = "URL" | "MEDIA" | "BIO" | "VCARD" | "WHATSAPP";
type CustomSubTab = "style" | "image" | "cta" | "privacy";
type ExportFmt = "png" | "svg" | "pdf";
type ExportSize = 512 | 1024 | 2048;

const ACCEPTED_MEDIA =
  ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.mp3,.wav,.mp4,.webm";

const SWATCH_PALETTE = [
  "#14171f",
  "#3d434b",
  "#5a4bf2",
  "#be185d",
  "#c2410c",
  "#0f766e",
  "#1d4ed8",
  "#3730a3",
  "#ffffff",
  "#ffe97a",
  "#c4efe0",
  "#ffd5c9",
  "#d3e4ff",
  "#e0daff",
  "#f6f7fb",
  "#fff7d6",
];

const CTA_OPTIONS: Array<{ value: CtaTemplate; label: string }> = [
  { value: "NONE", label: "None" },
  { value: "SCAN_ME", label: "Scan Me" },
  { value: "OPEN_MENU", label: "Open Menu" },
  { value: "OPEN_FORM", label: "Open Form" },
  { value: "PAY_HERE", label: "Pay Here" },
  { value: "CUSTOM", label: "Custom" },
];

export type StudioIncomingSeed = {
  key: number;
  tab?: StudioTab;
  url?: string;
  title?: string;
  customSlug?: string;
  text?: string;
  styleConfig?: StylePresetConfig;
  artworkKind?: "heart" | "cake" | "gradient";
  editingQr?: DashboardQr;
};

type BioLinkDraft = { id: string; label: string; url: string };

type UploadPlan = {
  uploadId: string;
  uploadUrl: string;
  headers: Record<string, string>;
};

type CreateResult = {
  id: string;
  slug: string;
  kind: string;
  title: string | null;
  publicUrl: string | null;
  qrCodeText: string;
  manageToken?: string;
};

function normalizeInputUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return trimmed.includes(".") ? `https://${trimmed}` : trimmed;
}

function isValidHttpUrl(raw: string): boolean {
  const normalized = normalizeInputUrl(raw);
  if (!/^https?:\/\//i.test(normalized)) return false;
  try {
    const parsed = new URL(normalized);
    return ["http:", "https:"].includes(parsed.protocol) && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

function toLocalDatetimeValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function safeHttpHref(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "#";
  const normalized = /^[a-z]+:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(normalized);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : "#";
  } catch {
    return "#";
  }
}

export function StudioView({
  incomingSeed,
  onOpenTemplates,
  onToast,
}: {
  incomingSeed: StudioIncomingSeed | null;
  onOpenTemplates: () => void;
  onToast: (message: string) => void;
}) {
  const [tab, setTab] = useState<StudioTab>("URL");
  const [customTab, setCustomTab] = useState<CustomSubTab>("style");

  const [url, setUrl] = useState("https://quarry.app/hello");
  const [title, setTitle] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [slugFeedback, setSlugFeedback] = useState<{
    tone: "good" | "bad" | "muted";
    text: string;
  }>();
  const [selectedFolderId, setSelectedFolderId] = useState("");
  const [folders, setFolders] = useState<Folder[]>([]);

  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaDragging, setMediaDragging] = useState(false);

  const [bioPage, setBioPage] = useState({
    pageTitle: "My Quarry Links",
    bio: "Curated links, ready in one scan.",
    avatarUrl: "",
    themeColor: "#5a4bf2",
  });
  const [bioLinks, setBioLinks] = useState<BioLinkDraft[]>([
    { id: "link-1", label: "Portfolio", url: "https://example.com" },
    { id: "link-2", label: "Instagram", url: "https://instagram.com" },
  ]);

  const [vcard, setVcard] = useState<VCardFields>({
    fullName: "",
    phone: "",
    email: "",
    companyRole: "",
    jobTitle: "",
    address: "",
    bio: "",
    website: "",
    linkedin: "",
    instagram: "",
    xHandle: "",
  });
  const [vcAvatarDataUrl, setVcAvatarDataUrl] = useState("");
  const [vcCropFile, setVcCropFile] = useState<File | null>(null);

  const [whatsapp, setWhatsapp] = useState({
    countryCode: "+91",
    phone: "",
    message: "Hello! I scanned your QR code.",
  });

  const [pin, setPin] = useState("");
  const [clearPin, setClearPin] = useState(false);
  const [editingPinProtected, setEditingPinProtected] = useState(false);
  const [editingAssetName, setEditingAssetName] = useState("");
  const [editingTab, setEditingTab] = useState<StudioTab | null>(null);
  const [maxScans, setMaxScans] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [routingRules, setRoutingRules] = useState<RoutingRules | null>(null);

  const [styleConfig, setStyleConfig] =
    useState<StylePresetConfig>(defaultStyleConfig);
  const [presets, setPresets] = useState<StylePreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [presetNameInput, setPresetNameInput] = useState("");
  const [presetBusy, setPresetBusy] = useState(false);

  const [blendImage, setBlendImage] = useState<HTMLImageElement | null>(null);
  const [blendPhotoName, setBlendPhotoName] = useState("");
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);

  const [exportSize, setExportSize] = useState<ExportSize>(1024);
  const [exportFormat, setExportFormat] = useState<ExportFmt>("png");
  const [quickTemplateIdx, setQuickTemplateIdx] = useState(0);

  const [colorPopover, setColorPopover] = useState<"fg" | "bg" | null>(null);
  const [fgHexDraft, setFgHexDraft] = useState(defaultStyleConfig.darkColor);
  const [bgHexDraft, setBgHexDraft] = useState(defaultStyleConfig.lightColor);
  const [score, setScore] = useState(100);
  const [busy, setBusy] = useState(false);
  const [editingQrId, setEditingQrId] = useState<string | null>(null);
  const [savedResult, setSavedResult] = useState<CreateResult | null>(null);
  const [error, setError] = useState<string>();
  const [draggingPreview, setDraggingPreview] = useState(false);

  const colorRowRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    ox: number;
    oy: number;
  } | null>(null);

  // Load folders and presets on mount
  useEffect(() => {
    void apiRequest<StylePreset[]>("/api/presets")
      .then(setPresets)
      .catch(() => undefined);
    void apiRequest<Folder[]>("/api/folders")
      .then(setFolders)
      .catch(() => undefined);
  }, []);

  // Apply incoming seeds (from Landing URL bar, Templates gallery, or History re-open)
  useEffect(() => {
    if (!incomingSeed) return;
    setError(undefined);
    setSavedResult(null);

    if (incomingSeed.editingQr) {
      const qr = incomingSeed.editingQr;
      setEditingQrId(qr.id);
      setTitle(qr.title || "");
      setCustomSlug(qr.slug);
      setSelectedFolderId(qr.folderId || "");
      setRoutingRules(qr.routingRules ?? null);
      setMaxScans(qr.maxScans ? String(qr.maxScans) : "");
      setExpiresAt(toLocalDatetimeValue(qr.expiresAt));
      setPin("");
      setClearPin(false);
      setEditingPinProtected(Boolean(qr.pinProtected));
      setEditingAssetName(qr.asset?.filename || "");
      setMediaFile(null);
      if (qr.styleConfig) {
        setStyleConfig({
          ...defaultStyleConfig,
          ...qr.styleConfig,
          blend: {
            ...defaultStyleConfig.blend,
            ...(qr.styleConfig.blend || {}),
          },
        });
      }
      if (qr.kind === "BIO" && qr.bioPage) {
        setTab("BIO");
        setEditingTab("BIO");
        setBioPage({
          pageTitle: qr.bioPage.pageTitle,
          bio: qr.bioPage.bio || "",
          avatarUrl: qr.bioPage.avatarUrl || "",
          themeColor: qr.bioPage.themeColor,
        });
        setBioLinks(
          qr.bioPage.links.map((l, idx) => ({
            id: l.id || `link-${idx}`,
            label: l.label,
            url: l.url,
          })),
        );
      } else if (qr.kind === "TEXT" && qr.text?.startsWith("BEGIN:VCARD")) {
        setTab("VCARD");
        setEditingTab("VCARD");
        setVcard(parseVCardText(qr.text));
      } else if (qr.kind === "MEDIA") {
        setTab("MEDIA");
        setEditingTab("MEDIA");
      } else {
        setTab("URL");
        setEditingTab("URL");
        setUrl(qr.defaultUrl || qr.publicUrl || "");
      }
      if (qr.publicUrl) {
        setSavedResult({
          id: qr.id,
          slug: qr.slug,
          kind: qr.kind,
          title: qr.title,
          publicUrl: qr.publicUrl,
          qrCodeText: qr.publicUrl,
        });
      }
      return;
    }

    setEditingQrId(null);
    setEditingTab(null);
    setEditingAssetName("");
    setEditingPinProtected(false);
    setClearPin(false);
    setMaxScans("");
    setExpiresAt("");
    setPin("");
    if (incomingSeed.tab) setTab(incomingSeed.tab);
    if (incomingSeed.url !== undefined) setUrl(incomingSeed.url);
    if (incomingSeed.title !== undefined) setTitle(incomingSeed.title);
    if (incomingSeed.customSlug !== undefined) setCustomSlug(incomingSeed.customSlug);
    if (incomingSeed.styleConfig) {
      setStyleConfig({
        ...defaultStyleConfig,
        ...incomingSeed.styleConfig,
        blend: {
          ...defaultStyleConfig.blend,
          ...(incomingSeed.styleConfig.blend || {}),
        },
      });
    }
    if (incomingSeed.artworkKind) {
      void createTemplateArtworkImage(incomingSeed.artworkKind).then((img) => {
        setBlendImage(img);
        setBlendPhotoName(`${incomingSeed.artworkKind}-artwork.png`);
      });
    } else if (incomingSeed.styleConfig) {
      setBlendImage(null);
      setBlendPhotoName("");
    }
  }, [incomingSeed]);

  // Live custom slug availability check
  useEffect(() => {
    const slug = customSlug.trim().toLowerCase();
    if (!slug) {
      setSlugFeedback(undefined);
      return;
    }
    if (editingQrId && savedResult?.slug === slug) {
      setSlugFeedback({ tone: "good", text: "Current slug" });
      return;
    }
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
      slug.length < 3 ||
      slug.length > 40
    ) {
      setSlugFeedback({
        tone: "bad",
        text: "3–40 lowercase letters, numbers, hyphens",
      });
      return;
    }
    setSlugFeedback({ tone: "muted", text: "Checking…" });
    const timer = window.setTimeout(() => {
      void fetch(
        `${API_BASE}/api/v1/qrs/check-slug?slug=${encodeURIComponent(slug)}`,
      )
        .then((res) => res.json())
        .then((data: { available: boolean; reason?: string }) => {
          setSlugFeedback(
            data.available
              ? { tone: "good", text: "Available" }
              : {
                  tone: "bad",
                  text:
                    data.reason === "reserved"
                      ? "Reserved route"
                      : "Already taken",
                },
          );
        })
        .catch(() => {
          setSlugFeedback({ tone: "muted", text: "Offline preview" });
        });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [customSlug, editingQrId, savedResult?.slug]);

  const vcardPayload = useMemo(() => buildVCard(vcard), [vcard]);
  const whatsappPayload = useMemo(
    () =>
      buildWhatsAppLink(whatsapp.countryCode, whatsapp.phone, whatsapp.message),
    [whatsapp],
  );

  const previewSlug = useMemo(() => {
    const cleaned = customSlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    return cleaned || "your-slug";
  }, [customSlug]);

  const previewPayload = useMemo(() => {
    const slugModified =
      Boolean(savedResult?.slug) &&
      customSlug.trim() !== "" &&
      customSlug.trim().toLowerCase() !== savedResult?.slug;
    if (
      savedResult?.qrCodeText &&
      !slugModified &&
      tab !== "VCARD" &&
      tab !== "WHATSAPP"
    ) {
      return savedResult.qrCodeText;
    }
    if (tab === "VCARD") {
      return vcard.fullName.trim()
        ? vcardPayload
        : "BEGIN:VCARD\nVERSION:3.0\nFN:Aisha Khan\nORG:Cafe Luna\nEND:VCARD";
    }
    if (tab === "WHATSAPP") {
      return whatsapp.phone.trim()
        ? whatsappPayload
        : "https://wa.me/919800000000?text=Hello";
    }
    if (tab === "URL") {
      if (customSlug.trim()) {
        return `${window.location.origin}/q/${previewSlug}`;
      }
      return normalizeInputUrl(url) || `${window.location.origin}/q/${previewSlug}`;
    }
    return `${window.location.origin}/q/${previewSlug}`;
  }, [
    savedResult,
    tab,
    vcard.fullName,
    vcardPayload,
    whatsapp.phone,
    whatsappPayload,
    customSlug,
    previewSlug,
    url,
  ]);

  const ctaLabel = ctaLabelFor(
    styleConfig.frameStyle,
    styleConfig.customCtaLabel,
  );

  const isFormMode = Boolean(blendImage && styleConfig.imageMode === "form");

  // Re-render live preview canvas cleanly
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    renderComposite(
      canvas,
      previewPayload,
      blendImage,
      styleConfig.blend.opacity,
      styleConfig.blend.scale,
      { x: styleConfig.blend.offsetX, y: styleConfig.blend.offsetY },
      Boolean(blendImage && styleConfig.imageMode !== "form"),
      ctaLabel,
      Boolean(styleConfig.transparentBg),
      styleConfig,
      560,
    );
    setScore(scanScore(canvas, previewPayload, styleConfig, isFormMode));
  }, [previewPayload, blendImage, styleConfig, ctaLabel, isFormMode]);

  // Clear pointer drag state if window blurs
  useEffect(() => {
    const clear = () => {
      previewDragRef.current = null;
      setDraggingPreview(false);
    };
    window.addEventListener("blur", clear);
    return () => window.removeEventListener("blur", clear);
  }, []);

  useEffect(() => {
    setFgHexDraft(styleConfig.darkColor);
    setBgHexDraft(styleConfig.lightColor);
  }, [styleConfig.darkColor, styleConfig.lightColor, colorPopover]);

  // Close color popover on Escape or outside click
  useEffect(() => {
    if (!colorPopover) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setColorPopover(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (
        colorRowRef.current &&
        !colorRowRef.current.contains(e.target as Node)
      ) {
        setColorPopover(null);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [colorPopover]);

  const updateBlend = useCallback(
    (patch: Partial<StylePresetConfig["blend"]>) => {
      setStyleConfig((current) => ({
        ...current,
        blend: { ...current.blend, ...patch },
      }));
    },
    [],
  );

  function handlePreviewPointerDown(
    event: React.PointerEvent<HTMLCanvasElement>,
  ) {
    if (!blendImage || styleConfig.imageMode === "form") return;
    if (previewDragRef.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    previewDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      ox: styleConfig.blend.offsetX,
      oy: styleConfig.blend.offsetY,
    };
    setDraggingPreview(true);
  }

  function handlePreviewPointerMove(
    event: React.PointerEvent<HTMLCanvasElement>,
  ) {
    const d = previewDragRef.current;
    const canvas = previewCanvasRef.current;
    if (!d || d.pointerId !== event.pointerId || !canvas) return;
    const factor = 720 / Math.max(1, canvas.getBoundingClientRect().width);
    updateBlend({
      offsetX: Math.round(
        Math.max(-420, Math.min(420, d.ox + (event.clientX - d.startX) * factor)),
      ),
      offsetY: Math.round(
        Math.max(-420, Math.min(420, d.oy + (event.clientY - d.startY) * factor)),
      ),
    });
  }

  function clearPreviewDrag(event?: React.PointerEvent<HTMLCanvasElement>) {
    if (
      event &&
      previewDragRef.current &&
      previewDragRef.current.pointerId !== event.pointerId
    ) {
      return;
    }
    previewDragRef.current = null;
    setDraggingPreview(false);
  }

  async function handleDownloadQr() {
    try {
      const slugBase = savedResult?.slug || previewSlug || "quarry-qr";
      if (exportFormat === "svg") {
        const svg = buildSvg(
          previewPayload,
          blendImage,
          styleConfig.blend.opacity,
          styleConfig.blend.scale,
          { x: styleConfig.blend.offsetX, y: styleConfig.blend.offsetY },
          ctaLabel,
          styleConfig,
          Boolean(styleConfig.transparentBg),
          exportSize,
        );
        downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${slugBase}.svg`);
        onToast(`Exported ${slugBase}.svg`);
        return;
      }
      if (exportFormat === "pdf") {
        const pdfBytes = await buildPdf(
          previewPayload,
          blendImage,
          styleConfig.blend.opacity,
          styleConfig.blend.scale,
          { x: styleConfig.blend.offsetX, y: styleConfig.blend.offsetY },
          ctaLabel,
          styleConfig,
        );
        downloadBlob(
          new Blob([pdfBytes as BlobPart], { type: "application/pdf" }),
          `${slugBase}.pdf`,
        );
        onToast(`Exported ${slugBase}.pdf`);
        return;
      }
      const pngBlob = await renderPngBlob(
        previewPayload,
        ctaLabel,
        styleConfig,
        blendImage,
        Boolean(styleConfig.transparentBg),
        exportSize,
      );
      downloadBlob(pngBlob, `${slugBase}-${exportSize}px.png`);
      onToast(`Exported ${slugBase} (${exportSize}px PNG)`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Export failed.");
    }
  }

  const bioLinksValid =
    bioLinks.length > 0 &&
    bioLinks.every(
      (link) => link.label.trim() && /^https?:\/\//i.test(link.url.trim()),
    );

  const canSave = useMemo(() => {
    if (tab === "URL") return isValidHttpUrl(url);
    if (tab === "MEDIA") return Boolean(mediaFile) || Boolean(editingQrId);
    if (tab === "BIO") return Boolean(bioPage.pageTitle.trim() && bioLinksValid);
    if (tab === "VCARD") {
      return Boolean(
        vcard.fullName.trim() &&
          (vcard.phone.trim() ||
            vcard.email.trim() ||
            vcard.website.trim() ||
            vcard.linkedin.trim()),
      );
    }
    if (tab === "WHATSAPP") {
      return (
        whatsappPayload.replace("https://wa.me/", "").split("?")[0].length >= 7
      );
    }
    return false;
  }, [
    tab,
    url,
    mediaFile,
    editingQrId,
    bioPage.pageTitle,
    bioLinksValid,
    vcard,
    whatsappPayload,
  ]);

  async function handleSaveQr() {
    if (!canSave) {
      setError(
        tab === "URL"
          ? "Enter a valid http:// or https:// destination URL first."
          : tab === "MEDIA"
            ? "Choose a PDF, DOC/DOCX, image, audio, or video file first."
            : tab === "BIO"
              ? "Add a Bio page title and at least one valid http(s) link."
              : tab === "VCARD"
                ? "Enter a full name and at least one contact method."
                : "Enter a valid WhatsApp phone number.",
      );
      return;
    }
    if (pin.trim() && !/^\d{4,12}$/.test(pin.trim())) {
      setError("Access PIN must be 4–12 digits.");
      return;
    }

    setBusy(true);
    setError(undefined);
    try {
      // Update existing QR if editing from History
      if (editingQrId) {
        const manageToken = getManageToken(editingQrId);
        const patchBody: Record<string, unknown> = {
          title: title.trim() || undefined,
          styleConfig,
          folderId: selectedFolderId || null,
          maxScans: maxScans.trim() ? Number(maxScans.trim()) : null,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        };
        if (customSlug.trim()) patchBody.customSlug = customSlug.trim().toLowerCase();
        if (clearPin) patchBody.pin = null;
        else if (pin.trim()) patchBody.pin = pin.trim();

        if (tab === "URL") {
          patchBody.url = normalizeInputUrl(url);
          patchBody.routingRules =
            routingRules && routingRules.rules.length > 0 ? routingRules : null;
        } else if (tab === "WHATSAPP") {
          patchBody.url = whatsappPayload;
        } else if (tab === "VCARD") {
          patchBody.text = vcardPayload;
        } else if (tab === "BIO") {
          patchBody.pageTitle = bioPage.pageTitle.trim();
          patchBody.bio = bioPage.bio.trim() || null;
          patchBody.avatarUrl = bioPage.avatarUrl.trim() || null;
          patchBody.themeColor = bioPage.themeColor;
          patchBody.links = bioLinks.map(({ id, label, url: linkUrl }) => ({
            id,
            label: label.trim(),
            url: normalizeInputUrl(linkUrl),
          }));
        } else if (tab === "MEDIA" && mediaFile) {
          const uploadMime = inferMediaMimeType(mediaFile);
          const plan = await apiRequest<UploadPlan>("/api/v1/uploads", {
            method: "POST",
            body: JSON.stringify({
              filename: mediaFile.name,
              mimeType: uploadMime,
              bytes: mediaFile.size,
            }),
          });
          const uploadRes = await fetch(plan.uploadUrl, {
            method: "PUT",
            headers: {
              "Content-Type": plan.headers["Content-Type"] || uploadMime,
            },
            body: mediaFile,
          });
          if (!uploadRes.ok) {
            throw new Error("The file upload was rejected by storage.");
          }
          await apiRequest(`/api/v1/uploads/${plan.uploadId}/complete`, {
            method: "POST",
            body: JSON.stringify({}),
          });
          patchBody.uploadId = plan.uploadId;
          setEditingAssetName(mediaFile.name);
          setMediaFile(null);
        }

        const updated = await apiRequest<CreateResult>(
          `/api/v1/qrs/${encodeURIComponent(editingQrId)}`,
          {
            method: "PATCH",
            headers: manageToken
              ? { "X-Quarry-Manage-Token": manageToken }
              : undefined,
            body: JSON.stringify(patchBody),
          },
        );
        setSavedResult(updated);
        if (clearPin) {
          setEditingPinProtected(false);
          setClearPin(false);
        } else if (pin.trim()) {
          setEditingPinProtected(true);
          setPin("");
        }
        onToast("Saved changes — printed QR stays valid");
        return;
      }

      const common: Record<string, unknown> = {
        title: title.trim() || undefined,
        customSlug: customSlug.trim().toLowerCase() || undefined,
        folderId: selectedFolderId || undefined,
        styleConfig,
        pin: pin.trim() || undefined,
        maxScans: maxScans.trim() ? Number(maxScans.trim()) : undefined,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
      };

      let body: Record<string, unknown>;

      if (tab === "URL") {
        body = {
          ...common,
          kind: "URL",
          url: normalizeInputUrl(url),
          routingRules:
            routingRules && routingRules.rules.length > 0
              ? {
                  timezone: routingRules.timezone,
                  rules: routingRules.rules.map((r) => ({
                    ...r,
                    targetUrl: normalizeInputUrl(r.targetUrl),
                  })),
                }
              : undefined,
        };
      } else if (tab === "WHATSAPP") {
        body = {
          ...common,
          kind: "URL",
          title: title.trim() || `WhatsApp · ${whatsapp.phone.trim()}`,
          url: whatsappPayload,
        };
      } else if (tab === "VCARD") {
        body = {
          ...common,
          kind: "TEXT",
          title: title.trim() || vcard.fullName.trim() || "Visiting Card",
          text: vcardPayload,
        };
      } else if (tab === "BIO") {
        body = {
          ...common,
          kind: "BIO",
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
      } else {
        if (!mediaFile) throw new Error("Choose a media file first.");
        const uploadMime = inferMediaMimeType(mediaFile);
        const plan = await apiRequest<UploadPlan>("/api/v1/uploads", {
          method: "POST",
          body: JSON.stringify({
            filename: mediaFile.name,
            mimeType: uploadMime,
            bytes: mediaFile.size,
          }),
        });
        const uploadRes = await fetch(plan.uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": plan.headers["Content-Type"] || uploadMime,
          },
          body: mediaFile,
        });
        if (!uploadRes.ok) {
          throw new Error("The file upload was rejected by storage.");
        }
        await apiRequest(`/api/v1/uploads/${plan.uploadId}/complete`, {
          method: "POST",
          body: JSON.stringify({}),
        });
        body = {
          ...common,
          kind: "MEDIA",
          title: title.trim() || mediaFile.name,
          uploadId: plan.uploadId,
        };
      }

      const created = await apiRequest<CreateResult>("/api/v1/qrs", {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (created.manageToken) {
        saveManageToken(created.id, created.manageToken);
      }
      setSavedResult(created);
      setCustomSlug(created.slug);
      onToast("QR saved to History");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save QR code.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveCurrentPreset() {
    const trimmed = presetNameInput.trim();
    if (!trimmed) {
      onToast("Enter a preset name first");
      return;
    }
    setPresetBusy(true);
    try {
      const created = await apiRequest<StylePreset>("/api/presets", {
        method: "POST",
        body: JSON.stringify({ name: trimmed, config: styleConfig }),
      });
      setPresets((curr) => [...curr, created]);
      setSelectedPresetId(created.id);
      setPresetNameInput("");
      onToast(`Saved preset "${created.name}"`);
    } catch (cause) {
      onToast(cause instanceof Error ? cause.message : "Could not save preset");
    } finally {
      setPresetBusy(false);
    }
  }

  async function deleteSelectedPreset() {
    if (!selectedPresetId) return;
    setPresetBusy(true);
    try {
      await apiRequest(`/api/presets/${encodeURIComponent(selectedPresetId)}`, {
        method: "DELETE",
      });
      setPresets((curr) => curr.filter((p) => p.id !== selectedPresetId));
      setSelectedPresetId("");
      onToast("Preset deleted");
    } catch (cause) {
      onToast(
        cause instanceof Error ? cause.message : "Could not delete preset",
      );
    } finally {
      setPresetBusy(false);
    }
  }

  function applyPresetById(id: string) {
    setSelectedPresetId(id);
    if (!id) {
      setStyleConfig(defaultStyleConfig);
      return;
    }
    const found = presets.find((p) => p.id === id);
    if (!found) return;
    setStyleConfig({
      ...defaultStyleConfig,
      ...found.config,
      blend: {
        ...defaultStyleConfig.blend,
        ...(found.config.blend || {}),
      },
    });
    onToast(`Applied "${found.name}"`);
  }

  function cycleQuickStyle() {
    const nextIdx = (quickTemplateIdx + 1) % QR_TEMPLATES.length;
    setQuickTemplateIdx(nextIdx);
    const tpl = QR_TEMPLATES[nextIdx];
    setStyleConfig({
      ...defaultStyleConfig,
      ...tpl.styleConfig,
      blend: {
        ...defaultStyleConfig.blend,
        ...(tpl.styleConfig.blend || {}),
      },
    });
    if (tpl.artworkKind) {
      void createTemplateArtworkImage(tpl.artworkKind).then((img) => {
        setBlendImage(img);
        setBlendPhotoName(`${tpl.artworkKind}-artwork.png`);
      });
    } else {
      setBlendImage(null);
      setBlendPhotoName("");
    }
    onToast(`Quick style: ${tpl.name}`);
  }

  function copyText(text: string, label = "Copied") {
    void navigator.clipboard
      .writeText(text)
      .then(() => onToast(label))
      .catch(() => onToast("Copy text manually"));
  }

  function applyMediaFile(file: File | undefined | null) {
    if (!file) return;
    setMediaFile(file);
    setError(undefined);
  }

  function handlePasteUrl() {
    void navigator.clipboard
      .readText()
      .then((raw) => {
        const trimmed = raw.trim();
        if (!/^https?:\/\//i.test(trimmed)) {
          onToast("Clipboard does not hold an http(s) link");
          return;
        }
        setUrl(trimmed);
        onToast("Link pasted");
      })
      .catch(() => onToast("Allow clipboard access or paste manually"));
  }

  const scoreLevel = score >= 80 ? "ok" : score >= 55 ? "mid" : "bad";
  const scoreLabel =
    score >= 80 ? "Excellent" : score >= 55 ? "Good" : "Risky";

  const vcInitials =
    (vcard.fullName.trim().match(/\b\w/g) || ["Q"])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "Q";
  const vcTelClean = vcard.phone.replace(/[^\d+]/g, "");

  return (
    <div className="q-studio-view">
      <div className="q-studio-header">
        <div>
          <h2>Studio</h2>
          <p className="q-mut">
            Configure your destination and style — live preview stays beside you.
          </p>
        </div>
        {editingQrId && (
          <button
            type="button"
            className="q-btn q-btn-sm"
            onClick={() => {
              setEditingQrId(null);
              setEditingTab(null);
              setEditingAssetName("");
              setEditingPinProtected(false);
              setClearPin(false);
              setSavedResult(null);
              setCustomSlug("");
              setTitle("");
              onToast("Started fresh QR");
            }}
          >
            New QR
          </button>
        )}
      </div>

      <div className="q-studio-grid">
        {/* LEFT COLUMN: Compact Mini-Cards fitting within desktop 100vh */}
        <div className="q-studio-left">
          {/* Mini-Card 1: Content & Source */}
          <section className="q-card q-studio-card" aria-label="QR content">
            <div className="q-tab-bar" role="tablist" aria-label="QR type">
              {(
                [
                  ["URL", "URL", "globe"],
                  ["MEDIA", "Media / Docs", "file"],
                  ["BIO", "Multi-Link", "grid"],
                  ["VCARD", "vCard", "card"],
                  ["WHATSAPP", "WhatsApp", "chat"],
                ] as const
              ).map(([key, label, ic]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  className={`q-tab-pill ${tab === key ? "on" : ""}`}
                  onClick={() => {
                    if (editingQrId && editingTab && key !== editingTab) {
                      setEditingQrId(null);
                      setEditingTab(null);
                      setEditingAssetName("");
                      setEditingPinProtected(false);
                      setClearPin(false);
                      setSavedResult(null);
                    }
                    setTab(key);
                    setError(undefined);
                  }}
                >
                  <Icon name={ic} size={15} />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {tab === "URL" && (
              <div className="q-form-stack">
                <label className="q-field">
                  <span>Destination URL</span>
                  <div className="q-input-inline">
                    <input
                      type="url"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      placeholder="https://example.com/menu"
                      autoComplete="url"
                    />
                    <button
                      type="button"
                      className="q-btn q-btn-sm"
                      onClick={handlePasteUrl}
                      aria-label="Paste URL from clipboard"
                    >
                      <Icon name="paste" size={14} />
                      Paste
                    </button>
                  </div>
                </label>
                <div className="q-grid2">
                  <label className="q-field">
                    <span>Title (optional)</span>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Café Luna Menu"
                      maxLength={120}
                    />
                  </label>
                  <label className="q-field">
                    <span>Folder (optional)</span>
                    <select
                      value={selectedFolderId}
                      onChange={(e) => setSelectedFolderId(e.target.value)}
                      aria-label="Campaign folder"
                    >
                      <option value="">Uncategorized</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}

            {tab === "MEDIA" && (
              <div className="q-form-stack">
                <label
                  className={`q-dz ${mediaDragging ? "ov" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setMediaDragging(true);
                  }}
                  onDragLeave={() => setMediaDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setMediaDragging(false);
                    applyMediaFile(e.dataTransfer.files?.[0]);
                  }}
                >
                  <input
                    type="file"
                    accept={ACCEPTED_MEDIA}
                    onChange={(e: ChangeEvent<HTMLInputElement>) =>
                      applyMediaFile(e.target.files?.[0])
                    }
                  />
                  <Icon name="upload" size={20} />
                  <div>
                    <strong>
                      {mediaFile
                        ? mediaFile.name
                        : editingAssetName
                          ? `Current file: ${editingAssetName} (drop to replace)`
                          : "Drop PDF, DOC/DOCX, image, audio or video"}
                    </strong>
                    <p className="q-mut">
                      {mediaFile
                        ? `${(mediaFile.size / 1024).toFixed(0)} KB · ${inferMediaMimeType(mediaFile)}`
                        : editingAssetName
                          ? "Leave empty to keep existing hosted file, or choose a replacement"
                          : "Up to 25 MB · hosted via Quarry short link"}
                    </p>
                  </div>
                </label>
                {mediaFile && (
                  <div className="q-file-row">
                    <span>{mediaFile.name}</span>
                    <button
                      type="button"
                      className="q-btn q-btn-sm q-btn-dng"
                      onClick={() => setMediaFile(null)}
                    >
                      Remove
                    </button>
                  </div>
                )}
                <div className="q-grid2">
                  <label className="q-field">
                    <span>Title (optional)</span>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Spring Menu PDF"
                      maxLength={120}
                    />
                  </label>
                  <label className="q-field">
                    <span>Folder (optional)</span>
                    <select
                      value={selectedFolderId}
                      onChange={(e) => setSelectedFolderId(e.target.value)}
                      aria-label="Campaign folder"
                    >
                      <option value="">Uncategorized</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}

            {tab === "BIO" && (
              <div className="q-split-preview">
                <div className="q-form-stack">
                  <div className="q-grid2">
                    <label className="q-field">
                      <span>Page title</span>
                      <input
                        type="text"
                        value={bioPage.pageTitle}
                        onChange={(e) =>
                          setBioPage((b) => ({ ...b, pageTitle: e.target.value }))
                        }
                        maxLength={120}
                      />
                    </label>
                    <label className="q-field">
                      <span>Accent color</span>
                      <input
                        type="color"
                        className="q-color-input"
                        value={bioPage.themeColor}
                        onChange={(e) =>
                          setBioPage((b) => ({ ...b, themeColor: e.target.value }))
                        }
                        aria-label="Bio page theme color"
                      />
                    </label>
                  </div>
                  <div className="q-grid2">
                    <label className="q-field">
                      <span>Short bio</span>
                      <input
                        type="text"
                        value={bioPage.bio}
                        onChange={(e) =>
                          setBioPage((b) => ({ ...b, bio: e.target.value }))
                        }
                        maxLength={280}
                      />
                    </label>
                    <label className="q-field">
                      <span>Avatar URL (optional)</span>
                      <input
                        type="url"
                        value={bioPage.avatarUrl}
                        onChange={(e) =>
                          setBioPage((b) => ({ ...b, avatarUrl: e.target.value }))
                        }
                        placeholder="https://..."
                      />
                    </label>
                  </div>
                  <div className="q-bio-links">
                    <div className="q-row-between">
                      <span className="q-mini-label">Links ({bioLinks.length})</span>
                      <button
                        type="button"
                        className="q-btn q-btn-sm"
                        onClick={() =>
                          setBioLinks((curr) => [
                            ...curr,
                            { id: `link-${Date.now()}`, label: "", url: "" },
                          ])
                        }
                      >
                        <Icon name="plus" size={14} />
                        Add link
                      </button>
                    </div>
                    <div className="q-bio-list">
                      {bioLinks.map((link, idx) => (
                        <div className="q-lr" key={link.id}>
                          <input
                            type="text"
                            value={link.label}
                            onChange={(e) =>
                              setBioLinks((curr) =>
                                curr.map((l) =>
                                  l.id === link.id
                                    ? { ...l, label: e.target.value }
                                    : l,
                                ),
                              )
                            }
                            placeholder="Label"
                            aria-label={`Link ${idx + 1} label`}
                          />
                          <input
                            type="url"
                            value={link.url}
                            onChange={(e) =>
                              setBioLinks((curr) =>
                                curr.map((l) =>
                                  l.id === link.id
                                    ? { ...l, url: e.target.value }
                                    : l,
                                ),
                              )
                            }
                            placeholder="https://..."
                            aria-label={`Link ${idx + 1} URL`}
                          />
                          <button
                            type="button"
                            className="q-btn q-btn-sm"
                            disabled={idx === 0}
                            onClick={() =>
                              setBioLinks((curr) => {
                                const next = [...curr];
                                [next[idx - 1], next[idx]] = [
                                  next[idx],
                                  next[idx - 1],
                                ];
                                return next;
                              })
                            }
                            aria-label={`Move link ${idx + 1} up`}
                          >
                            <Icon name="arrowUp" size={14} />
                          </button>
                          <button
                            type="button"
                            className="q-btn q-btn-sm"
                            disabled={idx === bioLinks.length - 1}
                            onClick={() =>
                              setBioLinks((curr) => {
                                const next = [...curr];
                                [next[idx + 1], next[idx]] = [
                                  next[idx],
                                  next[idx + 1],
                                ];
                                return next;
                              })
                            }
                            aria-label={`Move link ${idx + 1} down`}
                          >
                            <Icon name="arrowDown" size={14} />
                          </button>
                          <button
                            type="button"
                            className="q-btn q-btn-sm q-btn-dng"
                            disabled={bioLinks.length <= 1}
                            onClick={() =>
                              setBioLinks((curr) =>
                                curr.filter((l) => l.id !== link.id),
                              )
                            }
                            aria-label={`Remove link ${idx + 1}`}
                          >
                            <Icon name="x" size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Live Phone Bio Preview */}
                <div className="q-phone-frame" aria-label="Live Multi-Link phone preview">
                  <div
                    className="q-phone-screen"
                    style={{ "--bio-ac": bioPage.themeColor } as CSSProperties}
                  >
                    {bioPage.avatarUrl ? (
                      <img
                        src={bioPage.avatarUrl}
                        alt=""
                        className="q-phone-av"
                      />
                    ) : (
                      <div className="q-phone-av q-phone-av-txt">Q</div>
                    )}
                    <b>{bioPage.pageTitle || "Your Bio Page"}</b>
                    <p>{bioPage.bio || "Short tagline"}</p>
                    <div className="q-phone-links">
                      {bioLinks.map((l) => (
                        <span
                          key={l.id}
                          style={{ color: contrastTextColor(bioPage.themeColor) }}
                        >
                          {l.label || "Link"}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === "VCARD" && (
              <div className="q-split-preview">
                <div className="q-form-stack">
                  <div className="q-avr">
                    <div className="q-avp">
                      {vcAvatarDataUrl ? (
                        <img src={vcAvatarDataUrl} alt="Contact avatar" />
                      ) : (
                        <span>{vcInitials}</span>
                      )}
                    </div>
                    <div className="q-row">
                      <label className="q-btn q-btn-sm" tabIndex={0}>
                        Upload photo
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) setVcCropFile(f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {vcAvatarDataUrl && (
                        <button
                          type="button"
                          className="q-btn q-btn-sm q-btn-dng"
                          onClick={() => setVcAvatarDataUrl("")}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  {vcCropFile && (
                    <CropWidget
                      file={vcCropFile}
                      circle
                      onApply={(_canvas, dataUrl) => {
                        setVcAvatarDataUrl(dataUrl);
                        setVcCropFile(null);
                      }}
                      onCancel={() => setVcCropFile(null)}
                    />
                  )}

                  <div className="q-grid2">
                    <label className="q-field">
                      <span>Full name</span>
                      <input
                        type="text"
                        value={vcard.fullName}
                        onChange={(e) =>
                          setVcard((v) => ({ ...v, fullName: e.target.value }))
                        }
                        placeholder="Aisha Khan"
                      />
                    </label>
                    <label className="q-field">
                      <span>Job title</span>
                      <input
                        type="text"
                        value={vcard.jobTitle || ""}
                        onChange={(e) =>
                          setVcard((v) => ({ ...v, jobTitle: e.target.value }))
                        }
                        placeholder="Design Lead"
                      />
                    </label>
                  </div>
                  <div className="q-grid2">
                    <label className="q-field">
                      <span>Company</span>
                      <input
                        type="text"
                        value={vcard.companyRole}
                        onChange={(e) =>
                          setVcard((v) => ({ ...v, companyRole: e.target.value }))
                        }
                        placeholder="Café Luna"
                      />
                    </label>
                    <label className="q-field">
                      <span>Phone</span>
                      <input
                        type="tel"
                        value={vcard.phone}
                        onChange={(e) =>
                          setVcard((v) => ({ ...v, phone: e.target.value }))
                        }
                        placeholder="+91 98000 00000"
                      />
                    </label>
                  </div>
                  <div className="q-grid2">
                    <label className="q-field">
                      <span>Email</span>
                      <input
                        type="email"
                        value={vcard.email}
                        onChange={(e) =>
                          setVcard((v) => ({ ...v, email: e.target.value }))
                        }
                        placeholder="aisha@example.com"
                      />
                    </label>
                    <label className="q-field">
                      <span>Website</span>
                      <input
                        type="url"
                        value={vcard.website}
                        onChange={(e) =>
                          setVcard((v) => ({ ...v, website: e.target.value }))
                        }
                        placeholder="https://example.com"
                      />
                    </label>
                  </div>
                  <div className="q-grid2">
                    <label className="q-field">
                      <span>Location</span>
                      <input
                        type="text"
                        value={vcard.address || ""}
                        onChange={(e) =>
                          setVcard((v) => ({ ...v, address: e.target.value }))
                        }
                        placeholder="Indiranagar, Bengaluru"
                      />
                    </label>
                    <label className="q-field">
                      <span>Bio / tagline</span>
                      <input
                        type="text"
                        value={vcard.bio || ""}
                        onChange={(e) =>
                          setVcard((v) => ({ ...v, bio: e.target.value }))
                        }
                        maxLength={140}
                        placeholder="Product & print designer"
                      />
                    </label>
                  </div>
                  <div className="q-grid3">
                    <label className="q-field">
                      <span>LinkedIn URL</span>
                      <input
                        type="url"
                        value={vcard.linkedin}
                        onChange={(e) =>
                          setVcard((v) => ({ ...v, linkedin: e.target.value }))
                        }
                        placeholder="https://linkedin.com/in/..."
                      />
                    </label>
                    <label className="q-field">
                      <span>Instagram</span>
                      <input
                        type="text"
                        value={vcard.instagram || ""}
                        onChange={(e) =>
                          setVcard((v) => ({ ...v, instagram: e.target.value }))
                        }
                        placeholder="@handle"
                      />
                    </label>
                    <label className="q-field">
                      <span>X</span>
                      <input
                        type="text"
                        value={vcard.xHandle || ""}
                        onChange={(e) =>
                          setVcard((v) => ({ ...v, xHandle: e.target.value }))
                        }
                        placeholder="@handle"
                      />
                    </label>
                  </div>
                </div>

                {/* Digital Visiting Card Live Phone Preview */}
                <div
                  className="q-phone-frame"
                  aria-label="Digital Visiting Card live preview"
                >
                  <div className="q-phone-screen q-phone-vc">
                    {vcAvatarDataUrl ? (
                      <img src={vcAvatarDataUrl} alt="" className="q-phone-av" />
                    ) : (
                      <div className="q-phone-av q-phone-av-txt">
                        {vcInitials}
                      </div>
                    )}
                    <b>{vcard.fullName.trim() || "Your Name"}</b>
                    <p>
                      {[vcard.jobTitle, vcard.companyRole]
                        .filter(Boolean)
                        .join(" · ") || "Role · Company"}
                    </p>
                    {vcard.address && <small>{vcard.address}</small>}
                    {vcard.bio && <small>{vcard.bio}</small>}
                    <div className="q-vc-actions">
                      <button
                        type="button"
                        className="q-btn q-btn-sm q-btn-pri"
                        onClick={() =>
                          downloadBlob(
                            new Blob([vcardPayload], { type: "text/vcard" }),
                            `${(vcard.fullName || "contact").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.vcf`,
                          )
                        }
                      >
                        Save contact (.vcf)
                      </button>
                      {vcTelClean && (
                        <a className="q-btn q-btn-sm" href={`tel:${vcTelClean}`}>
                          Call
                        </a>
                      )}
                      {vcard.email.trim() && (
                        <a
                          className="q-btn q-btn-sm"
                          href={`mailto:${vcard.email.trim()}`}
                        >
                          Email
                        </a>
                      )}
                      {vcard.website.trim() && (
                        <a
                          className="q-btn q-btn-sm"
                          href={safeHttpHref(vcard.website)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Website
                        </a>
                      )}
                    </div>
                    {(vcard.linkedin.trim() ||
                      (vcard.instagram || "").trim() ||
                      (vcard.xHandle || "").trim()) && (
                      <div className="q-vso">
                        {vcard.linkedin.trim() && (
                          <a
                            href={safeHttpHref(vcard.linkedin)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            LinkedIn
                          </a>
                        )}
                        {(vcard.instagram || "").trim() && (
                          <a
                            href={`https://instagram.com/${(vcard.instagram || "").trim().replace(/^@/, "")}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Instagram
                          </a>
                        )}
                        {(vcard.xHandle || "").trim() && (
                          <a
                            href={`https://x.com/${(vcard.xHandle || "").trim().replace(/^@/, "")}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            X
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {tab === "WHATSAPP" && (
              <div className="q-form-stack">
                <div className="q-grid2">
                  <label className="q-field">
                    <span>Country code</span>
                    <input
                      type="text"
                      value={whatsapp.countryCode}
                      onChange={(e) =>
                        setWhatsapp((w) => ({
                          ...w,
                          countryCode: e.target.value,
                        }))
                      }
                      placeholder="+91"
                    />
                  </label>
                  <label className="q-field">
                    <span>Phone number</span>
                    <input
                      type="tel"
                      value={whatsapp.phone}
                      onChange={(e) =>
                        setWhatsapp((w) => ({ ...w, phone: e.target.value }))
                      }
                      placeholder="98000 00000"
                    />
                  </label>
                </div>
                <label className="q-field">
                  <span>Pre-filled message</span>
                  <textarea
                    rows={2}
                    value={whatsapp.message}
                    onChange={(e) =>
                      setWhatsapp((w) => ({ ...w, message: e.target.value }))
                    }
                    maxLength={1000}
                  />
                </label>
                <div className="q-payload-strip">
                  <span>wa.me link:</span>
                  <code>{whatsappPayload}</code>
                </div>
              </div>
            )}
          </section>

          {/* Mini-Card 2: Style, Image Blend / Form-a-QR, CTA Frame, Privacy & Schedule */}
          <section className="q-card q-studio-card" aria-label="Customization">
            <div className="q-subtab-bar" role="tablist" aria-label="Style tools">
              {(
                [
                  ["style", "Style & Colors"],
                  ["image", "Image & Form-a-QR"],
                  ["cta", "CTA Frame"],
                  ["privacy", "Privacy & Schedule"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={customTab === key}
                  className={`q-subtab ${customTab === key ? "on" : ""}`}
                  onClick={() => setCustomTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {customTab === "style" && (
              <div className="q-form-stack">
                <div className="q-style-row" ref={colorRowRef}>
                  <div className="q-field">
                    <span>Dot shape</span>
                    <div className="q-seg3" role="group" aria-label="Dot shape">
                      {(
                        [
                          ["square", "Square"],
                          ["rounded", "Rounded"],
                          ["dot", "Dots"],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          className={styleConfig.dotStyle === val ? "on" : ""}
                          onClick={() =>
                            setStyleConfig((s) => ({ ...s, dotStyle: val }))
                          }
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="q-field">
                    <span>Dots</span>
                    <div className="q-color-wrap">
                      <button
                        type="button"
                        className="q-cb"
                        onClick={() =>
                          setColorPopover((p) => (p === "fg" ? null : "fg"))
                        }
                      >
                        <i style={{ backgroundColor: styleConfig.darkColor }} />
                        <span>{styleConfig.darkColor}</span>
                      </button>
                      {colorPopover === "fg" && (
                        <div className="q-cm" role="dialog" aria-label="Dots color">
                          <div className="q-sg">
                            {SWATCH_PALETTE.map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                style={{ backgroundColor: hex }}
                                className={
                                  styleConfig.darkColor.toLowerCase() === hex
                                    ? "on"
                                    : ""
                                }
                                onClick={() => {
                                  setStyleConfig((s) => ({ ...s, darkColor: hex }));
                                  setColorPopover(null);
                                }}
                                aria-label={hex}
                              />
                            ))}
                          </div>
                          <input
                            type="text"
                            maxLength={7}
                            value={fgHexDraft}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const next = raw.startsWith("#") ? raw : `#${raw}`;
                              setFgHexDraft(next);
                              if (/^#[0-9a-f]{6}$/i.test(next)) {
                                setStyleConfig((s) => ({
                                  ...s,
                                  darkColor: next.toLowerCase(),
                                }));
                              }
                            }}
                            onBlur={() => setFgHexDraft(styleConfig.darkColor)}
                            aria-label="Dots hex color"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="q-field">
                    <span>Background</span>
                    <div className="q-color-wrap">
                      <button
                        type="button"
                        className="q-cb"
                        onClick={() =>
                          setColorPopover((p) => (p === "bg" ? null : "bg"))
                        }
                      >
                        <i style={{ backgroundColor: styleConfig.lightColor }} />
                        <span>{styleConfig.lightColor}</span>
                      </button>
                      {colorPopover === "bg" && (
                        <div
                          className="q-cm"
                          role="dialog"
                          aria-label="Background color"
                        >
                          <div className="q-sg">
                            {SWATCH_PALETTE.map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                style={{ backgroundColor: hex }}
                                className={
                                  styleConfig.lightColor.toLowerCase() === hex
                                    ? "on"
                                    : ""
                                }
                                onClick={() => {
                                  setStyleConfig((s) => ({ ...s, lightColor: hex }));
                                  setColorPopover(null);
                                }}
                                aria-label={hex}
                              />
                            ))}
                          </div>
                          <input
                            type="text"
                            maxLength={7}
                            value={bgHexDraft}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const next = raw.startsWith("#") ? raw : `#${raw}`;
                              setBgHexDraft(next);
                              if (/^#[0-9a-f]{6}$/i.test(next)) {
                                setStyleConfig((s) => ({
                                  ...s,
                                  lightColor: next.toLowerCase(),
                                }));
                              }
                            }}
                            onBlur={() => setBgHexDraft(styleConfig.lightColor)}
                            aria-label="Background hex color"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="q-preset-strip">
                  <select
                    value={selectedPresetId}
                    onChange={(e) => applyPresetById(e.target.value)}
                    aria-label="Saved style presets"
                  >
                    <option value="">Default Quarry</option>
                    {presets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  {selectedPresetId && (
                    <button
                      type="button"
                      className="q-btn q-btn-sm q-btn-dng"
                      onClick={() => void deleteSelectedPreset()}
                      disabled={presetBusy}
                    >
                      Delete
                    </button>
                  )}
                  <input
                    type="text"
                    value={presetNameInput}
                    onChange={(e) => setPresetNameInput(e.target.value)}
                    placeholder="New preset name…"
                    maxLength={80}
                    aria-label="Preset name"
                  />
                  <button
                    type="button"
                    className="q-btn q-btn-sm"
                    onClick={() => void saveCurrentPreset()}
                    disabled={presetBusy}
                  >
                    Save style
                  </button>
                </div>
              </div>
            )}

            {customTab === "image" && (
              <div className="q-form-stack">
                <div className="q-row-between">
                  <div className="q-row">
                    <label className="q-btn q-btn-sm" tabIndex={0}>
                      <Icon name="image" size={15} />
                      {blendImage ? "Replace image" : "Upload image"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) setPendingCropFile(f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {blendImage && (
                      <button
                        type="button"
                        className="q-btn q-btn-sm q-btn-dng"
                        onClick={() => {
                          setBlendImage(null);
                          setBlendPhotoName("");
                          setPendingCropFile(null);
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {blendPhotoName && (
                    <span className="q-mut q-file-tag">{blendPhotoName}</span>
                  )}
                </div>

                {pendingCropFile && (
                  <CropWidget
                    file={pendingCropFile}
                    circle={false}
                    onApply={(_c, dataUrl) => {
                      const fileName = pendingCropFile.name;
                      const img = new Image();
                      img.onload = () => {
                        setBlendImage(img);
                        setBlendPhotoName(fileName);
                        setPendingCropFile(null);
                        updateBlend({ offsetX: 0, offsetY: 0, scale: 1 });
                        onToast("1:1 image applied");
                      };
                      img.src = dataUrl;
                    }}
                    onCancel={() => setPendingCropFile(null)}
                  />
                )}

                {blendImage && !pendingCropFile && (
                  <div className="q-form-stack">
                    <div className="q-seg2" role="group" aria-label="Image QR mode">
                      <button
                        type="button"
                        className={
                          (styleConfig.imageMode || "blend") === "blend"
                            ? "on"
                            : ""
                        }
                        onClick={() =>
                          setStyleConfig((s) => ({ ...s, imageMode: "blend" }))
                        }
                      >
                        Blend inside 4×4 grid
                      </button>
                      <button
                        type="button"
                        className={
                          styleConfig.imageMode === "form" ? "on" : ""
                        }
                        onClick={() =>
                          setStyleConfig((s) => ({ ...s, imageMode: "form" }))
                        }
                      >
                        Form-a-QR Pixel-Color
                      </button>
                    </div>

                    {(styleConfig.imageMode || "blend") === "blend" ? (
                      <div className="q-grid2">
                        <label className="q-field">
                          <span>
                            Opacity ({Math.round(styleConfig.blend.opacity * 100)}%)
                          </span>
                          <input
                            type="range"
                            min="0.05"
                            max="0.45"
                            step="0.01"
                            value={styleConfig.blend.opacity}
                            onChange={(e) =>
                              updateBlend({ opacity: Number(e.target.value) })
                            }
                          />
                        </label>
                        <label className="q-field">
                          <span>
                            Zoom ({styleConfig.blend.scale.toFixed(2)}×)
                          </span>
                          <input
                            type="range"
                            min="0.6"
                            max="2.0"
                            step="0.05"
                            value={styleConfig.blend.scale}
                            onChange={(e) =>
                              updateBlend({ scale: Number(e.target.value) })
                            }
                          />
                        </label>
                      </div>
                    ) : (
                      <div className="q-grid2">
                        <label className="q-field">
                          <span>
                            Light veil (
                            {Math.round(
                              (styleConfig.pixelColor?.veilOpacity ?? 0.62) * 100,
                            )}
                            %)
                          </span>
                          <input
                            type="range"
                            min="0.4"
                            max="0.8"
                            step="0.02"
                            value={styleConfig.pixelColor?.veilOpacity ?? 0.62}
                            onChange={(e) =>
                              setStyleConfig((s) => ({
                                ...s,
                                pixelColor: {
                                  veilOpacity: Number(e.target.value),
                                  darkMultiplier:
                                    s.pixelColor?.darkMultiplier ?? 0.28,
                                },
                              }))
                            }
                          />
                        </label>
                        <label className="q-field">
                          <span>
                            Module ink depth (
                            {Math.round(
                              (styleConfig.pixelColor?.darkMultiplier ?? 0.28) *
                                100,
                            )}
                            %)
                          </span>
                          <input
                            type="range"
                            min="0.18"
                            max="0.45"
                            step="0.02"
                            value={styleConfig.pixelColor?.darkMultiplier ?? 0.28}
                            onChange={(e) =>
                              setStyleConfig((s) => ({
                                ...s,
                                pixelColor: {
                                  veilOpacity:
                                    s.pixelColor?.veilOpacity ?? 0.62,
                                  darkMultiplier: Number(e.target.value),
                                },
                              }))
                            }
                          />
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {!blendImage && !pendingCropFile && (
                  <p className="q-mut">
                    Upload a JPG, PNG, or WebP to crop 1:1 and either blend
                    inside the 4×4 safe zone or render full Form-a-QR pixel
                    modules.
                  </p>
                )}
              </div>
            )}

            {customTab === "cta" && (
              <div className="q-form-stack">
                <div className="q-chips">
                  {CTA_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={
                        styleConfig.frameStyle === opt.value ? "on" : ""
                      }
                      onClick={() =>
                        setStyleConfig((s) => ({ ...s, frameStyle: opt.value }))
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {styleConfig.frameStyle === "CUSTOM" && (
                  <label className="q-field">
                    <span>Custom CTA text</span>
                    <input
                      type="text"
                      maxLength={32}
                      value={styleConfig.customCtaLabel}
                      onChange={(e) =>
                        setStyleConfig((s) => ({
                          ...s,
                          customCtaLabel: e.target.value,
                        }))
                      }
                      placeholder="e.g. View Portfolio"
                    />
                  </label>
                )}
              </div>
            )}

            {customTab === "privacy" && (
              <div className="q-form-stack">
                <div className="q-grid3">
                  <label className="q-field">
                    <span>
                      {editingPinProtected ? "Replace PIN" : "Access PIN (4–12 digits)"}
                    </span>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={12}
                      value={pin}
                      onChange={(e) => {
                        setPin(e.target.value);
                        if (e.target.value) setClearPin(false);
                      }}
                      placeholder={editingPinProtected ? "PIN set" : "Optional"}
                    />
                  </label>
                  <label className="q-field">
                    <span>Max scans</span>
                    <input
                      type="number"
                      min={1}
                      value={maxScans}
                      onChange={(e) => setMaxScans(e.target.value)}
                      placeholder="Unlimited"
                    />
                  </label>
                  <label className="q-field">
                    <span>Expires at</span>
                    <input
                      type="datetime-local"
                      value={expiresAt}
                      onChange={(e) => setExpiresAt(e.target.value)}
                    />
                  </label>
                </div>
                {editingPinProtected && (
                  <label className="q-tg-compact">
                    <input
                      type="checkbox"
                      className="q-sw"
                      checked={clearPin}
                      onChange={(e) => {
                        setClearPin(e.target.checked);
                        if (e.target.checked) setPin("");
                      }}
                    />
                    <span>Remove existing PIN lock</span>
                  </label>
                )}
                {tab === "URL" && (
                  <ScheduleRedirectsEditor
                    compact
                    value={routingRules}
                    onChange={setRoutingRules}
                    defaultUrl={url.trim() || undefined}
                  />
                )}
              </div>
            )}
          </section>

          {error && (
            <div className="q-notice q-notice-err" role="alert">
              <Icon name="x" size={16} />
              <span>{error}</span>
            </div>
          )}

          {savedResult && (
            <div className="q-notice q-notice-ok" role="status">
              <Icon name="check" size={16} />
              <div className="q-saved-meta">
                <span>
                  Saved{" "}
                  <strong>
                    {savedResult.publicUrl || `/q/${savedResult.slug}`}
                  </strong>
                </span>
                {savedResult.manageToken && (
                  <button
                    type="button"
                    className="q-btn q-btn-sm"
                    onClick={() =>
                      copyText(savedResult.manageToken || "", "Management token copied")
                    }
                  >
                    Copy one-time token
                  </button>
                )}
                {savedResult.publicUrl && (
                  <a
                    className="q-btn q-btn-sm"
                    href={`/q/${savedResult.slug}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open viewer
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: 100% Stationary Live Preview Card */}
        <aside className="q-card q-dock" aria-label="Live preview">
          {/* Card Header: Scanability badge ABOVE QR box (never overlapping quiet zone) */}
          <div className="q-dock-head">
            <span className="q-dock-title">
              {savedResult ? "Hosted QR" : "Live preview"}
            </span>
            <div className="q-row">
              {score < 80 && (
                <button
                  type="button"
                  className="q-fix-btn"
                  onClick={() =>
                    setStyleConfig((s) => ({
                      ...s,
                      darkColor: "#14171f",
                      lightColor: "#ffffff",
                      blend: { ...s.blend, opacity: 0.14 },
                    }))
                  }
                >
                  Auto-fix
                </button>
              )}
              <span className="q-scb" data-l={scoreLevel}>
                {score} · {scoreLabel}
              </span>
            </div>
          </div>

          {/* QR Canvas Box */}
          <div
            className={`q-pvc ${styleConfig.transparentBg ? "q-pvc-tp" : ""}`}
          >
            <div className="q-sq">
              <canvas
                ref={previewCanvasRef}
                width={560}
                height={560}
                className={
                  blendImage && styleConfig.imageMode !== "form"
                    ? draggingPreview
                      ? "q-grabbing"
                      : "q-grab"
                    : ""
                }
                onPointerDown={handlePreviewPointerDown}
                onPointerMove={handlePreviewPointerMove}
                onPointerUp={clearPreviewDrag}
                onPointerCancel={clearPreviewDrag}
                onLostPointerCapture={clearPreviewDrag}
                aria-label="Live QR code preview"
              />
            </div>
          </div>

          {/* Primary Actions */}
          <div className="q-acts2">
            <button
              type="button"
              className="q-btn q-btn-pri"
              onClick={() => void handleDownloadQr()}
            >
              <Icon name="download" size={16} />
              Download QR
            </button>
            <button
              type="button"
              className="q-btn"
              onClick={() => void handleSaveQr()}
              disabled={busy}
            >
              <Icon name="save" size={16} />
              {busy ? "Saving…" : editingQrId ? "Update" : "Save"}
            </button>
          </div>

          {/* 4 Compact Controls Below Download / Save */}
          <div className="q-dock-controls">
            {/* Control 1: Short URL + Copy */}
            <div className="q-sbar">
              <span>/q/</span>
              <input
                type="text"
                value={customSlug}
                onChange={(e) =>
                  setCustomSlug(
                    e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                  )
                }
                placeholder="your-slug"
                maxLength={40}
                aria-label="Short link slug"
              />
              {slugFeedback && (
                <small className={`q-slug-dot ${slugFeedback.tone}`}>
                  {slugFeedback.text}
                </small>
              )}
              <button
                type="button"
                className="q-btn q-btn-sm q-icon-sq"
                onClick={() =>
                  copyText(
                    savedResult?.publicUrl ||
                      `${window.location.origin}/q/${previewSlug}`,
                    "Short URL copied",
                  )
                }
                aria-label="Copy short link"
              >
                <Icon name="copy" size={14} />
              </button>
            </div>

            {/* Controls 2 & 3: Resolution 512px/1024px/2048px & Export PNG/SVG/PDF */}
            <div className="q-qrow">
              <div
                className="q-seg3"
                role="group"
                aria-label="Export resolution"
              >
                {([512, 1024, 2048] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    className={exportSize === sz ? "on" : ""}
                    onClick={() => setExportSize(sz)}
                  >
                    {sz}px
                  </button>
                ))}
              </div>
              <div className="q-seg3" role="group" aria-label="Export format">
                {(["png", "svg", "pdf"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    className={exportFormat === fmt ? "on" : ""}
                    onClick={() => setExportFormat(fmt)}
                  >
                    {fmt.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {/* Control 4: Transparent BG toggle + Quick Style/Template shortcut */}
            <div className="q-dock-foot-row">
              <label className="q-tg-compact">
                <input
                  type="checkbox"
                  className="q-sw"
                  checked={Boolean(styleConfig.transparentBg)}
                  onChange={(e) =>
                    setStyleConfig((s) => ({
                      ...s,
                      transparentBg: e.target.checked,
                    }))
                  }
                />
                <span>Transparent BG</span>
              </label>
              <div className="q-row">
                <button
                  type="button"
                  className="q-btn q-btn-sm"
                  onClick={cycleQuickStyle}
                  title="Cycle curated style"
                >
                  <Icon name="spark" size={14} />
                  Quick style
                </button>
                <button
                  type="button"
                  className="q-btn q-btn-sm"
                  onClick={onOpenTemplates}
                >
                  Templates
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
