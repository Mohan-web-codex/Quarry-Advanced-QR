import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  apiRequest,
  ctaLabelFor,
  defaultStyleConfig,
  getManageToken,
  type DashboardQr,
  type Folder,
  type ResolveResult,
  type RoutingRules,
  type StylePresetConfig,
} from "../api";
import { downloadBlob, renderComposite, renderPngBlob } from "../qr-render";
import {
  createTemplateArtworkImage,
  QR_TEMPLATES,
  type QrTemplateItem,
} from "../templates";
import { Icon } from "./Icons";
import { ScheduleRedirectsEditor } from "./ScheduleRedirectsEditor";

const FOLDER_COLORS = [
  "#14171f",
  "#5a4bf2",
  "#0f766e",
  "#be185d",
  "#c2410c",
  "#1d4ed8",
];

function QrThumb({
  text,
  styleConfig,
  artworkKind,
  size = 160,
}: {
  text: string;
  styleConfig?: StylePresetConfig | null;
  artworkKind?: QrTemplateItem["artworkKind"];
  size?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    const cfg: StylePresetConfig = {
      ...defaultStyleConfig,
      ...(styleConfig || {}),
      blend: {
        ...defaultStyleConfig.blend,
        ...(styleConfig?.blend || {}),
      },
    };
    const cta = ctaLabelFor(cfg.frameStyle, cfg.customCtaLabel);

    async function draw() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      let img: HTMLImageElement | null = null;
      if (artworkKind) {
        img = await createTemplateArtworkImage(artworkKind);
      }
      if (cancelled) return;
      renderComposite(
        canvas,
        text,
        img,
        cfg.blend.opacity,
        cfg.blend.scale,
        { x: cfg.blend.offsetX, y: cfg.blend.offsetY },
        false,
        cta,
        Boolean(cfg.transparentBg),
        cfg,
        size,
      );
    }
    void draw();
    return () => {
      cancelled = true;
    };
  }, [text, styleConfig, artworkKind, size]);

  return <canvas ref={canvasRef} width={size} height={size} />;
}

type SettingsDraft = {
  title: string;
  customSlug: string;
  url: string;
  pin: string;
  clearPin: boolean;
  maxScans: string;
  expiresAt: string;
  disabled: boolean;
};

function toLocalDatetimeValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TemplatesView({
  initialTab = "templates",
  onUseTemplate,
  onEditInStudio,
  onCreateQr,
  onToast,
}: {
  initialTab?: "templates" | "history";
  onUseTemplate: (tpl: QrTemplateItem) => void;
  onEditInStudio: (qr: DashboardQr) => void;
  onCreateQr: () => void;
  onToast: (message: string) => void;
}) {
  const [subView, setSubView] = useState<"templates" | "history">(initialTab);
  const [qrs, setQrs] = useState<DashboardQr[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [activeFolder, setActiveFolder] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderColor, setFolderColor] = useState(FOLDER_COLORS[0]);
  const [folderBusy, setFolderBusy] = useState(false);

  const [openQrId, setOpenQrId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, SettingsDraft>>({});
  const [schedules, setSchedules] = useState<
    Record<string, RoutingRules | null>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [resolvePreview, setResolvePreview] = useState<
    Record<string, ResolveResult>
  >({});

  const refreshHistory = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const [qrRows, folderRows] = await Promise.all([
        apiRequest<DashboardQr[]>("/api/qrs"),
        apiRequest<Folder[]>("/api/folders"),
      ]);
      setQrs(qrRows);
      setFolders(folderRows);
      setSchedules((curr) => {
        const next: Record<string, RoutingRules | null> = {};
        for (const qr of qrRows) {
          next[qr.id] = qr.id in curr ? curr[qr.id] : (qr.routingRules ?? null);
        }
        return next;
      });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to load QR history.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  const uncategorizedCount = useMemo(
    () => qrs.filter((q) => !q.folderId).length,
    [qrs],
  );

  const filteredQrs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return qrs.filter((item) => {
      if (activeFolder === "uncategorized" && item.folderId) return false;
      if (
        activeFolder !== "all" &&
        activeFolder !== "uncategorized" &&
        item.folderId !== activeFolder
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (item.title || "").toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        (item.defaultUrl || "").toLowerCase().includes(q)
      );
    });
  }, [qrs, activeFolder, searchQuery]);

  async function handleCreateFolder(event: React.FormEvent) {
    event.preventDefault();
    if (!folderName.trim()) return;
    setFolderBusy(true);
    try {
      const created = await apiRequest<Folder>("/api/folders", {
        method: "POST",
        body: JSON.stringify({ name: folderName.trim(), color: folderColor }),
      });
      setFolders((curr) => [...curr, created]);
      setFolderName("");
      setNewFolderOpen(false);
      setActiveFolder(created.id);
      onToast(`Created folder "${created.name}"`);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not create folder.",
      );
    } finally {
      setFolderBusy(false);
    }
  }

  async function handleDeleteFolder(folder: Folder) {
    try {
      await apiRequest(`/api/folders/${encodeURIComponent(folder.id)}`, {
        method: "DELETE",
      });
      if (activeFolder === folder.id) setActiveFolder("all");
      onToast(`Deleted folder "${folder.name}"`);
      await refreshHistory();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not delete folder.",
      );
    }
  }

  async function handleAssignFolder(qrId: string, folderId: string) {
    try {
      const url =
        folderId === "uncategorized"
          ? `/api/folders/uncategorized/qrs/${encodeURIComponent(qrId)}`
          : `/api/folders/${encodeURIComponent(folderId)}/qrs/${encodeURIComponent(qrId)}`;
      await apiRequest(url, { method: "PATCH" });
      onToast("Folder updated");
      await refreshHistory();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not update folder.",
      );
    }
  }

  function openSettings(qr: DashboardQr) {
    if (openQrId === qr.id) {
      setOpenQrId(null);
      return;
    }
    setDrafts((curr) => ({
      ...curr,
      [qr.id]: {
        title: qr.title || "",
        customSlug: qr.slug,
        url: qr.defaultUrl || "",
        pin: "",
        clearPin: false,
        maxScans: qr.maxScans ? String(qr.maxScans) : "",
        expiresAt: toLocalDatetimeValue(qr.expiresAt),
        disabled: Boolean(qr.disabled),
      },
    }));
    setSchedules((curr) => ({
      ...curr,
      [qr.id]: qr.routingRules ?? null,
    }));
    setOpenQrId(qr.id);
  }

  async function handleSaveSettings(qr: DashboardQr) {
    const draft = drafts[qr.id];
    if (!draft) return;
    if (draft.pin && !/^\d{4,12}$/.test(draft.pin)) {
      setError("PIN must be 4–12 digits.");
      return;
    }
    setSavingId(qr.id);
    setError(undefined);
    try {
      const manageToken = getManageToken(qr.id);
      const body: Record<string, unknown> = {
        title: draft.title.trim() || undefined,
        disabled: draft.disabled,
        maxScans: draft.maxScans.trim() ? Number(draft.maxScans.trim()) : null,
        expiresAt: draft.expiresAt
          ? new Date(draft.expiresAt).toISOString()
          : null,
      };
      if (draft.customSlug.trim() && draft.customSlug.trim() !== qr.slug) {
        body.customSlug = draft.customSlug.trim().toLowerCase();
      }
      if (qr.kind === "URL" && draft.url.trim()) {
        const rawUrl = draft.url.trim();
        body.url = /^[a-z][a-z0-9+.-]*:/i.test(rawUrl)
          ? rawUrl
          : rawUrl.includes(".")
            ? `https://${rawUrl}`
            : rawUrl;
        const ruleDraft = schedules[qr.id];
        body.routingRules =
          ruleDraft && ruleDraft.rules.length > 0 ? ruleDraft : null;
      }
      if (draft.clearPin) body.pin = null;
      else if (draft.pin) body.pin = draft.pin;

      await apiRequest(`/api/v1/qrs/${encodeURIComponent(qr.id)}`, {
        method: "PATCH",
        headers: manageToken
          ? { "X-Quarry-Manage-Token": manageToken }
          : undefined,
        body: JSON.stringify(body),
      });
      onToast("Updated — printed QR stays identical");
      await refreshHistory();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save changes.",
      );
    } finally {
      setSavingId(null);
    }
  }

  async function handleDeleteQr(qr: DashboardQr) {
    if (confirmDeleteId !== qr.id) {
      setConfirmDeleteId(qr.id);
      return;
    }
    setDeletingId(qr.id);
    setError(undefined);
    try {
      const manageToken = getManageToken(qr.id);
      await apiRequest(`/api/v1/qrs/${encodeURIComponent(qr.id)}`, {
        method: "DELETE",
        headers: manageToken
          ? { "X-Quarry-Manage-Token": manageToken }
          : undefined,
      });
      setConfirmDeleteId(null);
      if (openQrId === qr.id) setOpenQrId(null);
      onToast("QR deleted");
      await refreshHistory();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not delete QR code.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function handleTestResolve(qr: DashboardQr) {
    try {
      const resolved = await apiRequest<ResolveResult>(
        `/api/resolve/${encodeURIComponent(qr.slug)}?preview=true`,
      );
      setResolvePreview((curr) => ({ ...curr, [qr.id]: resolved }));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not preview redirect.",
      );
    }
  }

  async function handleDownloadHistoryQr(qr: DashboardQr) {
    const cfg: StylePresetConfig = {
      ...defaultStyleConfig,
      ...(qr.styleConfig || {}),
      blend: {
        ...defaultStyleConfig.blend,
        ...(qr.styleConfig?.blend || {}),
      },
    };
    const cta = ctaLabelFor(cfg.frameStyle, cfg.customCtaLabel);
    const text =
      qr.publicUrl || qr.text || `${window.location.origin}/q/${qr.slug}`;
    const blob = await renderPngBlob(text, cta, cfg, null, Boolean(cfg.transparentBg), 1024);
    downloadBlob(blob, `${qr.slug}.png`);
    onToast(`Downloaded ${qr.slug}.png`);
  }

  return (
    <div className="q-view">
      <div className="q-ph1">
        <div>
          <h2>Templates &amp; History</h2>
          <p className="q-mut">
            Start from a curated QR style or manage saved dynamic codes from this
            browser.
          </p>
        </div>

        <div className="q-row">
          <div className="q-seg2" role="tablist" aria-label="Templates and History">
            <button
              type="button"
              role="tab"
              aria-selected={subView === "templates"}
              className={subView === "templates" ? "on" : ""}
              onClick={() => setSubView("templates")}
            >
              Templates ({QR_TEMPLATES.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === "history"}
              className={subView === "history" ? "on" : ""}
              onClick={() => setSubView("history")}
            >
              History ({qrs.length})
            </button>
          </div>
          {subView === "history" && (
            <button
              type="button"
              className="q-btn"
              onClick={() => setNewFolderOpen((o) => !o)}
            >
              + Folder
            </button>
          )}
          <button type="button" className="q-btn q-btn-pri" onClick={onCreateQr}>
            Open Studio
          </button>
        </div>
      </div>

      {subView === "templates" ? (
        <div className="q-tpl-grid">
          {QR_TEMPLATES.map((tpl) => (
            <article className="q-card q-tpl-card" key={tpl.id}>
              <div
                className="q-tpl-stage"
                style={{ backgroundColor: tpl.accentBg }}
              >
                <QrThumb
                  text={tpl.sampleText}
                  styleConfig={tpl.styleConfig}
                  artworkKind={tpl.artworkKind}
                  size={200}
                />
              </div>
              <div className="q-tpl-body">
                <div className="q-row-between">
                  <h3>{tpl.name}</h3>
                  <span className="q-tag">{tpl.styleConfig.dotStyle}</span>
                </div>
                <p className="q-mut">{tpl.description}</p>
                <button
                  type="button"
                  className="q-btn q-btn-pri q-btn-wide"
                  onClick={() => onUseTemplate(tpl)}
                >
                  Use in Studio
                  <Icon name="arrow" size={16} className="q-ic-ar" />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="q-history-wrap">
          {newFolderOpen && (
            <form className="q-card q-folder-bar" onSubmit={handleCreateFolder}>
              <input
                type="text"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="Folder name (e.g. Café Luna)"
                maxLength={80}
                required
              />
              <div className="q-row">
                {FOLDER_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`q-fdot-pick ${folderColor === hex ? "on" : ""}`}
                    style={{ backgroundColor: hex }}
                    onClick={() => setFolderColor(hex)}
                    aria-label={`Color ${hex}`}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="q-btn q-btn-pri q-btn-sm"
                disabled={folderBusy}
              >
                {folderBusy ? "Adding…" : "Create folder"}
              </button>
              <button
                type="button"
                className="q-btn q-btn-sm"
                onClick={() => setNewFolderOpen(false)}
              >
                Cancel
              </button>
            </form>
          )}

          <div className="q-history-toolbar">
            <div className="q-pills" role="tablist" aria-label="Folders">
              <button
                type="button"
                role="tab"
                aria-selected={activeFolder === "all"}
                className={activeFolder === "all" ? "on" : ""}
                onClick={() => setActiveFolder("all")}
              >
                All ({qrs.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeFolder === "uncategorized"}
                className={activeFolder === "uncategorized" ? "on" : ""}
                onClick={() => setActiveFolder("uncategorized")}
              >
                Uncategorized ({uncategorizedCount})
              </button>
              {folders.map((folder) => {
                const count =
                  folder.qrCount ??
                  qrs.filter((q) => q.folderId === folder.id).length;
                return (
                  <div className="q-fpill-wrap" key={folder.id}>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeFolder === folder.id}
                      className={activeFolder === folder.id ? "on" : ""}
                      onClick={() => setActiveFolder(folder.id)}
                    >
                      <span
                        className="q-fdot"
                        style={{ backgroundColor: folder.color }}
                      />
                      {folder.name} ({count})
                    </button>
                    <button
                      type="button"
                      className="q-fpill-del"
                      onClick={() => void handleDeleteFolder(folder)}
                      aria-label={`Delete folder ${folder.name}`}
                    >
                      <Icon name="x" size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
            <input
              type="search"
              className="q-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, slug, or URL…"
              aria-label="Search QR history"
            />
          </div>

          {error && (
            <div className="q-notice q-notice-err" role="alert">
              <Icon name="x" size={16} />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="q-card q-empty">
              <p className="q-mut">Loading your saved QRs…</p>
            </div>
          ) : filteredQrs.length === 0 ? (
            <div className="q-card q-empty">
              <h3>No saved QRs in this view yet</h3>
              <p className="q-mut">
                Save a URL, Media, Multi-Link, or Visiting Card QR in Studio and
                it will appear here immediately.
              </p>
              <button
                type="button"
                className="q-btn q-btn-pri"
                onClick={onCreateQr}
              >
                Create QR in Studio
              </button>
            </div>
          ) : (
            <div className="q-qg">
              {filteredQrs.map((qr) => {
                const isOpen = openQrId === qr.id;
                const draft = drafts[qr.id];
                const resolved = resolvePreview[qr.id];
                const previewText =
                  qr.publicUrl ||
                  qr.text ||
                  `${window.location.origin}/q/${qr.slug}`;

                return (
                  <article className="q-card q-qc" key={qr.id}>
                    <div className="q-qc-top">
                      <div className="q-qc-tile">
                        <QrThumb
                          text={previewText}
                          styleConfig={qr.styleConfig}
                          size={140}
                        />
                      </div>
                      <div className="q-qc-meta">
                        <h3>{qr.title || `/${qr.slug}`}</h3>
                        <small>
                          {qr.defaultUrl ||
                            qr.asset?.filename ||
                            qr.bioPage?.pageTitle ||
                            qr.publicUrl ||
                            `/q/${qr.slug}`}
                        </small>
                        <div className="q-tags">
                          <span className="q-tag q-tag-bu">{qr.kind}</span>
                          {qr.pinProtected && <span className="q-tag">PIN</span>}
                          {(qr.routingRules?.rules?.length ?? 0) > 0 && (
                            <span className="q-tag">Scheduled</span>
                          )}
                          {qr.disabled && (
                            <span className="q-tag q-tag-bad">Paused</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="q-qc-stats">
                      <span className="q-tn">
                        <strong>{(qr.scanCount ?? 0).toLocaleString()}</strong>{" "}
                        scans
                      </span>
                      <span className="q-mut">/q/{qr.slug}</span>
                    </div>

                    <div className="q-qc-folder">
                      <select
                        value={qr.folderId || "uncategorized"}
                        onChange={(e) =>
                          void handleAssignFolder(qr.id, e.target.value)
                        }
                        aria-label={`Folder for ${qr.title || qr.slug}`}
                      >
                        <option value="uncategorized">No folder</option>
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="q-acts">
                      <button
                        type="button"
                        className="q-btn q-btn-sm"
                        onClick={() => onEditInStudio(qr)}
                      >
                        Re-open
                      </button>
                      {qr.publicUrl && (
                        <button
                          type="button"
                          className="q-btn q-btn-sm"
                          onClick={() => {
                            void navigator.clipboard
                              .writeText(qr.publicUrl || "")
                              .then(() => onToast("Copied link"));
                          }}
                        >
                          Copy
                        </button>
                      )}
                      <button
                        type="button"
                        className="q-btn q-btn-sm"
                        onClick={() => void handleDownloadHistoryQr(qr)}
                      >
                        PNG
                      </button>
                      <button
                        type="button"
                        className={`q-btn q-btn-sm ${isOpen ? "q-btn-pri" : ""}`}
                        onClick={() => openSettings(qr)}
                      >
                        {isOpen ? "Close" : "Swap / Lock"}
                      </button>
                      <button
                        type="button"
                        className="q-btn q-btn-sm q-btn-dng"
                        disabled={deletingId === qr.id}
                        onClick={() => void handleDeleteQr(qr)}
                      >
                        {deletingId === qr.id
                          ? "Deleting…"
                          : confirmDeleteId === qr.id
                            ? "Confirm delete"
                            : "Delete"}
                      </button>
                    </div>

                    {isOpen && draft && (
                      <div className="q-qc-settings">
                        <div className="q-grid2">
                          <label className="q-field">
                            <span>Title</span>
                            <input
                              type="text"
                              value={draft.title}
                              onChange={(e) =>
                                setDrafts((c) => ({
                                  ...c,
                                  [qr.id]: { ...draft, title: e.target.value },
                                }))
                              }
                            />
                          </label>
                          <label className="q-field">
                            <span>Custom slug</span>
                            <input
                              type="text"
                              value={draft.customSlug}
                              onChange={(e) =>
                                setDrafts((c) => ({
                                  ...c,
                                  [qr.id]: {
                                    ...draft,
                                    customSlug: e.target.value.toLowerCase(),
                                  },
                                }))
                              }
                            />
                          </label>
                        </div>

                        {qr.kind === "URL" && (
                          <label className="q-field">
                            <span>Dynamic destination URL</span>
                            <input
                              type="url"
                              value={draft.url}
                              onChange={(e) =>
                                setDrafts((c) => ({
                                  ...c,
                                  [qr.id]: { ...draft, url: e.target.value },
                                }))
                              }
                            />
                          </label>
                        )}

                        <div className="q-grid3">
                          <label className="q-field">
                            <span>
                              {qr.pinProtected ? "Replace PIN" : "PIN lock"}
                            </span>
                            <input
                              type="password"
                              inputMode="numeric"
                              maxLength={12}
                              value={draft.pin}
                              onChange={(e) =>
                                setDrafts((c) => ({
                                  ...c,
                                  [qr.id]: {
                                    ...draft,
                                    pin: e.target.value,
                                    clearPin: false,
                                  },
                                }))
                              }
                              placeholder="4–12 digits"
                            />
                          </label>
                          <label className="q-field">
                            <span>Max scans</span>
                            <input
                              type="number"
                              min={1}
                              value={draft.maxScans}
                              onChange={(e) =>
                                setDrafts((c) => ({
                                  ...c,
                                  [qr.id]: { ...draft, maxScans: e.target.value },
                                }))
                              }
                              placeholder="Unlimited"
                            />
                          </label>
                          <label className="q-field">
                            <span>Expires at</span>
                            <input
                              type="datetime-local"
                              value={draft.expiresAt}
                              onChange={(e) =>
                                setDrafts((c) => ({
                                  ...c,
                                  [qr.id]: {
                                    ...draft,
                                    expiresAt: e.target.value,
                                  },
                                }))
                              }
                            />
                          </label>
                        </div>

                        <div className="q-row">
                          <label className="q-tg-compact">
                            <input
                              type="checkbox"
                              className="q-sw"
                              checked={draft.disabled}
                              onChange={(e) =>
                                setDrafts((c) => ({
                                  ...c,
                                  [qr.id]: { ...draft, disabled: e.target.checked },
                                }))
                              }
                            />
                            <span>Pause redirects</span>
                          </label>
                          {qr.pinProtected && (
                            <label className="q-tg-compact">
                              <input
                                type="checkbox"
                                className="q-sw"
                                checked={draft.clearPin}
                                onChange={(e) =>
                                  setDrafts((c) => ({
                                    ...c,
                                    [qr.id]: {
                                      ...draft,
                                      clearPin: e.target.checked,
                                      pin: e.target.checked ? "" : draft.pin,
                                    },
                                  }))
                                }
                              />
                              <span>Remove PIN</span>
                            </label>
                          )}
                        </div>

                        {qr.kind === "URL" && (
                          <ScheduleRedirectsEditor
                            compact
                            value={schedules[qr.id] ?? null}
                            onChange={(next) =>
                              setSchedules((c) => ({ ...c, [qr.id]: next }))
                            }
                            defaultUrl={draft.url || qr.defaultUrl}
                          />
                        )}

                        <div className="q-row-between">
                          {qr.kind === "URL" ? (
                            <button
                              type="button"
                              className="q-btn q-btn-sm"
                              onClick={() => void handleTestResolve(qr)}
                            >
                              Preview active URL
                            </button>
                          ) : (
                            <span />
                          )}
                          <button
                            type="button"
                            className="q-btn q-btn-sm q-btn-pri"
                            disabled={savingId === qr.id}
                            onClick={() => void handleSaveSettings(qr)}
                          >
                            {savingId === qr.id ? "Saving…" : "Save changes"}
                          </button>
                        </div>

                        {resolved && (
                          <div className="q-payload-strip">
                            <span>Resolves now to:</span>
                            <code>{resolved.targetUrl}</code>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
