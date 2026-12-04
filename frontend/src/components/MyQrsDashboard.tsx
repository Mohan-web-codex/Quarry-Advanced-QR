import { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiRequest,
  type DashboardQr,
  type Folder,
  type ResolveResult,
  type RoutingRules,
} from "../api";
import { ScheduleRedirectsEditor } from "./ScheduleRedirectsEditor";

const FOLDER_COLORS = [
  "#8039DF",
  "#191736",
  "#0F766E",
  "#2563EB",
  "#D97706",
  "#DC2626",
];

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

function validateRoutingRules(rules: RoutingRules | null): string | null {
  if (!rules || rules.rules.length === 0) return null;
  for (let i = 0; i < rules.rules.length; i += 1) {
    const rule = rules.rules[i];
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(rule.startTime)) {
      return `Window ${i + 1}: enter a valid start time.`;
    }
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(rule.endTime)) {
      return `Window ${i + 1}: enter a valid end time.`;
    }
    if (!rule.days.length) {
      return `Window ${i + 1}: select at least one day.`;
    }
    try {
      const parsed = new URL(rule.targetUrl.trim());
      if (!["http:", "https:"].includes(parsed.protocol)) {
        return `Window ${i + 1}: target URL must use http:// or https://.`;
      }
    } catch {
      return `Window ${i + 1}: enter a valid target URL.`;
    }
  }
  return null;
}

export function MyQrsDashboard({
  onCreateQr,
}: {
  onCreateQr: () => void;
}) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [qrs, setQrs] = useState<DashboardQr[]>([]);
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderColor, setFolderColor] = useState(FOLDER_COLORS[0]);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderError, setFolderError] = useState<string>();

  const [openSettingsQrId, setOpenSettingsQrId] = useState<string | null>(null);
  const [draftSchedules, setDraftSchedules] = useState<
    Record<string, RoutingRules | null>
  >({});
  const [settingsDrafts, setSettingsDrafts] = useState<
    Record<string, SettingsDraft>
  >({});
  const [savingQrId, setSavingQrId] = useState<string | null>(null);
  const [savingCoreQrId, setSavingCoreQrId] = useState<string | null>(null);
  const [assigningQrId, setAssigningQrId] = useState<string | null>(null);
  const [resolvePreview, setResolvePreview] = useState<
    Record<string, ResolveResult>
  >({});

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const [folderRows, qrRows] = await Promise.all([
        apiRequest<Folder[]>("/api/folders"),
        apiRequest<DashboardQr[]>("/api/v1/qrs"),
      ]);
      setFolders(folderRows);
      setQrs(qrRows);
      setDraftSchedules((current) => {
        const next: Record<string, RoutingRules | null> = {};
        for (const qr of qrRows) {
          next[qr.id] =
            qr.id in current ? current[qr.id] : (qr.routingRules ?? null);
        }
        return next;
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load your QR library.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const uncategorizedCount = useMemo(
    () => qrs.filter((qr) => !qr.folderId).length,
    [qrs],
  );

  const filteredQrs = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return qrs.filter((qr) => {
      if (activeFilter === "uncategorized" && qr.folderId) return false;
      if (
        activeFilter !== "all" &&
        activeFilter !== "uncategorized" &&
        qr.folderId !== activeFilter
      ) {
        return false;
      }
      if (!query) return true;
      return (
        (qr.title || "").toLowerCase().includes(query) ||
        qr.slug.toLowerCase().includes(query) ||
        (qr.defaultUrl || "").toLowerCase().includes(query)
      );
    });
  }, [qrs, activeFilter, searchQuery]);

  async function createFolder(event: React.FormEvent) {
    event.preventDefault();
    if (!folderName.trim()) {
      setFolderError("Enter a folder name.");
      return;
    }
    setFolderBusy(true);
    setFolderError(undefined);
    try {
      const created = await apiRequest<Folder>("/api/folders", {
        method: "POST",
        body: JSON.stringify({
          name: folderName.trim(),
          color: folderColor,
        }),
      });
      setFolders((current) => [...current, created]);
      setFolderName("");
      setFolderColor(FOLDER_COLORS[0]);
      setNewFolderOpen(false);
      setActiveFilter(created.id);
      setNotice(`Folder "${created.name}" created.`);
    } catch (cause) {
      setFolderError(
        cause instanceof Error ? cause.message : "Could not create folder.",
      );
    } finally {
      setFolderBusy(false);
    }
  }

  async function deleteFolder(folder: Folder) {
    setError(undefined);
    try {
      await apiRequest(`/api/folders/${encodeURIComponent(folder.id)}`, {
        method: "DELETE",
      });
      if (activeFilter === folder.id) setActiveFilter("all");
      setNotice(
        `Deleted folder "${folder.name}". Its QRs remain uncategorized.`,
      );
      await refreshAll();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not delete folder.",
      );
    }
  }

  async function assignFolder(qrId: string, targetFolderId: string) {
    setAssigningQrId(qrId);
    setError(undefined);
    setNotice(undefined);
    try {
      const endpoint =
        targetFolderId === "uncategorized"
          ? `/api/folders/uncategorized/qrs/${encodeURIComponent(qrId)}`
          : `/api/folders/${encodeURIComponent(targetFolderId)}/qrs/${encodeURIComponent(qrId)}`;
      await apiRequest(endpoint, { method: "PATCH" });
      await refreshAll();
      setNotice("Updated QR folder assignment.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not move QR code.",
      );
    } finally {
      setAssigningQrId(null);
    }
  }

  async function saveCoreSettings(qr: DashboardQr) {
    const draft = settingsDrafts[qr.id];
    if (!draft) return;
    if (draft.pin && !/^\d{4,12}$/.test(draft.pin)) {
      setError("PIN must be 4–12 digits.");
      return;
    }
    if (qr.kind === "URL" && draft.url.trim()) {
      try {
        const parsed = new URL(draft.url.trim());
        if (!["http:", "https:"].includes(parsed.protocol)) {
          setError("Destination URL must start with http:// or https://.");
          return;
        }
      } catch {
        setError("Enter a valid destination URL.");
        return;
      }
    }

    setSavingCoreQrId(qr.id);
    setError(undefined);
    setNotice(undefined);
    try {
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
        body.url = draft.url.trim();
      }
      if (draft.clearPin) {
        body.pin = null;
      } else if (draft.pin) {
        body.pin = draft.pin;
      }

      await apiRequest(`/api/v1/qrs/${encodeURIComponent(qr.id)}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      await refreshAll();
      setSettingsDrafts((current) => ({
        ...current,
        [qr.id]: {
          ...draft,
          pin: "",
          clearPin: false,
        },
      }));
      setNotice(`Saved settings for /q/${draft.customSlug.trim() || qr.slug}.`);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save QR settings.",
      );
    } finally {
      setSavingCoreQrId(null);
    }
  }

  async function saveSchedule(qr: DashboardQr) {
    const draft = draftSchedules[qr.id] ?? null;
    const validationError = validateRoutingRules(draft);
    if (validationError) {
      setError(validationError);
      return;
    }
    setSavingQrId(qr.id);
    setError(undefined);
    setNotice(undefined);
    try {
      const normalized =
        draft && draft.rules.length > 0
          ? {
              timezone: draft.timezone,
              rules: draft.rules.map((rule) => ({
                ...rule,
                targetUrl: rule.targetUrl.trim(),
              })),
            }
          : null;
      const updated = await apiRequest<{
        id: string;
        routingRules: RoutingRules | null;
      }>(`/api/v1/qrs/${encodeURIComponent(qr.id)}/routing-rules`, {
        method: "PATCH",
        body: JSON.stringify({ routingRules: normalized }),
      });
      setQrs((current) =>
        current.map((item) =>
          item.id === qr.id
            ? { ...item, routingRules: updated.routingRules }
            : item,
        ),
      );
      setDraftSchedules((current) => ({
        ...current,
        [qr.id]: updated.routingRules,
      }));
      setNotice(`Saved redirect schedule for /q/${qr.slug}.`);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save redirect schedule.",
      );
    } finally {
      setSavingQrId(null);
    }
  }

  async function testResolve(qr: DashboardQr) {
    setError(undefined);
    try {
      const resolved = await apiRequest<ResolveResult>(
        `/api/resolve/${encodeURIComponent(qr.slug)}?preview=true`,
      );
      setResolvePreview((current) => ({ ...current, [qr.id]: resolved }));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to evaluate scheduled redirect.",
      );
    }
  }

  function toggleSettings(qr: DashboardQr) {
    if (openSettingsQrId === qr.id) {
      setOpenSettingsQrId(null);
      return;
    }
    setDraftSchedules((current) => ({
      ...current,
      [qr.id]: qr.routingRules ?? null,
    }));
    setSettingsDrafts((current) => ({
      ...current,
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
    setOpenSettingsQrId(qr.id);
  }

  return (
    <div className="dashboard-page">
      <div className="workspace-heading">
        <div>
          <h1>My QRs &amp; Folders</h1>
          <p>
            Organize campaigns into folders, swap dynamic destinations, lock
            links with PINs or expiry, and configure scheduled redirects.
          </p>
        </div>
        <div className="dashboard-header-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => {
              setFolderError(undefined);
              setNewFolderOpen(true);
            }}
          >
            + New Folder
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={onCreateQr}
          >
            + Create QR
          </button>
        </div>
      </div>

      <div className="dashboard-toolbar">
        <div
          className="folder-pills"
          role="tablist"
          aria-label="Campaign folders"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === "all"}
            className={`folder-pill ${activeFilter === "all" ? "active" : ""}`}
            onClick={() => setActiveFilter("all")}
          >
            <span>All QRs</span>
            <small className="tabular-nums">{qrs.length}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === "uncategorized"}
            className={`folder-pill ${activeFilter === "uncategorized" ? "active" : ""}`}
            onClick={() => setActiveFilter("uncategorized")}
          >
            <span>Uncategorized</span>
            <small className="tabular-nums">{uncategorizedCount}</small>
          </button>
          {folders.map((folder) => {
            const count =
              folder.qrCount ??
              qrs.filter((qr) => qr.folderId === folder.id).length;
            return (
              <div
                key={folder.id}
                className={`folder-pill-group ${activeFilter === folder.id ? "active" : ""}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilter === folder.id}
                  className={`folder-pill ${activeFilter === folder.id ? "active" : ""}`}
                  onClick={() => setActiveFilter(folder.id)}
                >
                  <span
                    className="folder-dot"
                    style={{ backgroundColor: folder.color }}
                  />
                  <span>{folder.name}</span>
                  <small className="tabular-nums">{count}</small>
                </button>
                <button
                  type="button"
                  className="folder-pill-delete"
                  onClick={() => void deleteFolder(folder)}
                  aria-label={`Delete folder ${folder.name}`}
                  title={`Delete folder ${folder.name}`}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
        {qrs.length > 0 && (
          <input
            type="search"
            className="dashboard-search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Filter by title, slug, or URL…"
            aria-label="Search QR codes"
          />
        )}
      </div>

      {error && (
        <div className="notice notice-error dashboard-notice" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="notice notice-success dashboard-notice" role="status">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="qr-cards-grid" aria-busy="true">
          <div className="panel skeleton-card-tall" />
          <div className="panel skeleton-card-tall" />
          <div className="panel skeleton-card-tall" />
        </div>
      ) : filteredQrs.length === 0 ? (
        <div className="panel dashboard-empty">
          <h3>
            {qrs.length === 0
              ? "No QR codes saved in this browser yet"
              : "No matching QR codes"}
          </h3>
          <p>
            {qrs.length === 0
              ? "Create your first QR in the Studio and it will appear here automatically."
              : "Try clearing your search filter or assigning QRs to this folder."}
          </p>
          <button
            type="button"
            className="button button-primary"
            onClick={onCreateQr}
          >
            Create QR in Studio
          </button>
        </div>
      ) : (
        <div className="qr-cards-grid">
          {filteredQrs.map((qr) => {
            const scheduleCount = qr.routingRules?.rules?.length ?? 0;
            const settingsOpen = openSettingsQrId === qr.id;
            const resolved = resolvePreview[qr.id];
            const draft = settingsDrafts[qr.id];
            return (
              <article className="panel qr-card" key={qr.id}>
                <div className="qr-card-top">
                  <div className="qr-card-badges">
                    <span className="kind-badge">{qr.kind}</span>
                    {qr.folder ? (
                      <span className="folder-tag">
                        <span
                          className="folder-dot"
                          style={{ backgroundColor: qr.folder.color }}
                        />
                        {qr.folder.name}
                      </span>
                    ) : (
                      <span className="folder-tag folder-tag-muted">
                        Uncategorized
                      </span>
                    )}
                    {qr.pinProtected && (
                      <span className="schedule-badge">PIN</span>
                    )}
                    {qr.disabled && (
                      <span className="status-pill status-pill-bad">
                        Paused
                      </span>
                    )}
                    {scheduleCount > 0 && (
                      <span className="schedule-badge">
                        {scheduleCount}{" "}
                        {scheduleCount === 1 ? "schedule" : "schedules"}
                      </span>
                    )}
                  </div>
                  <span className="qr-card-scans tabular-nums">
                    {qr.scanCount ?? 0} scans
                  </span>
                </div>

                <h3 className="qr-card-title">{qr.title || `/${qr.slug}`}</h3>
                <p className="qr-card-slug">
                  {qr.publicUrl || `/q/${qr.slug}`}
                </p>
                {qr.defaultUrl && (
                  <p className="qr-card-dest">
                    Default: <span>{qr.defaultUrl}</span>
                  </p>
                )}

                <div className="qr-card-folder-row">
                  <label className="qr-folder-select-wrap">
                    <span>Folder</span>
                    <select
                      value={qr.folderId || "uncategorized"}
                      disabled={assigningQrId === qr.id}
                      onChange={(event) =>
                        void assignFolder(qr.id, event.target.value)
                      }
                      aria-label={`Assign folder for ${qr.title || qr.slug}`}
                    >
                      <option value="uncategorized">Uncategorized</option>
                      {folders.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="qr-card-actions">
                  {qr.publicUrl && (
                    <button
                      type="button"
                      className="button button-secondary compact-button"
                      onClick={() => {
                        void navigator.clipboard
                          .writeText(qr.publicUrl || "")
                          .then(() => setNotice("Copied QR link."));
                      }}
                    >
                      Copy link
                    </button>
                  )}
                  <a
                    className="button button-secondary compact-button"
                    href={`/q/${qr.slug}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open viewer
                  </a>
                  <button
                    type="button"
                    className={`button compact-button ${settingsOpen ? "button-primary" : "button-secondary"}`}
                    onClick={() => toggleSettings(qr)}
                  >
                    {settingsOpen ? "Close settings" : "Settings"}
                  </button>
                </div>

                {settingsOpen && draft && (
                  <div className="qr-card-settings">
                    <div className="qr-settings-meta tabular-nums">
                      <span>Slug: /{qr.slug}</span>
                      <span>
                        Created: {new Date(qr.createdAt).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="qr-settings-block">
                      <strong>Dynamic Destination &amp; Privacy Locks</strong>
                      <div className="qr-settings-fields">
                        <label className="field">
                          <span>Title</span>
                          <input
                            value={draft.title}
                            onChange={(event) =>
                              setSettingsDrafts((current) => ({
                                ...current,
                                [qr.id]: { ...draft, title: event.target.value },
                              }))
                            }
                            maxLength={120}
                          />
                        </label>
                        <label className="field">
                          <span>Custom slug</span>
                          <input
                            value={draft.customSlug}
                            onChange={(event) =>
                              setSettingsDrafts((current) => ({
                                ...current,
                                [qr.id]: {
                                  ...draft,
                                  customSlug: event.target.value.toLowerCase(),
                                },
                              }))
                            }
                            maxLength={40}
                          />
                        </label>
                        {qr.kind === "URL" && (
                          <label className="field">
                            <span>Destination URL</span>
                            <input
                              type="url"
                              value={draft.url}
                              onChange={(event) =>
                                setSettingsDrafts((current) => ({
                                  ...current,
                                  [qr.id]: { ...draft, url: event.target.value },
                                }))
                              }
                            />
                          </label>
                        )}
                        <div className="schedule-time-grid">
                          <label className="field">
                            <span>
                              {qr.pinProtected
                                ? "Replace PIN (4–12 digits)"
                                : "Set PIN (optional)"}
                            </span>
                            <input
                              inputMode="numeric"
                              value={draft.pin}
                              onChange={(event) =>
                                setSettingsDrafts((current) => ({
                                  ...current,
                                  [qr.id]: {
                                    ...draft,
                                    pin: event.target.value,
                                    clearPin: false,
                                  },
                                }))
                              }
                              placeholder={
                                qr.pinProtected ? "••••" : "4–12 digits"
                              }
                            />
                          </label>
                          <label className="field">
                            <span>Max scans</span>
                            <input
                              type="number"
                              min={1}
                              value={draft.maxScans}
                              onChange={(event) =>
                                setSettingsDrafts((current) => ({
                                  ...current,
                                  [qr.id]: {
                                    ...draft,
                                    maxScans: event.target.value,
                                  },
                                }))
                              }
                              placeholder="Unlimited"
                            />
                          </label>
                        </div>
                        <label className="field">
                          <span>Expires at</span>
                          <input
                            type="datetime-local"
                            value={draft.expiresAt}
                            onChange={(event) =>
                              setSettingsDrafts((current) => ({
                                ...current,
                                [qr.id]: {
                                  ...draft,
                                  expiresAt: event.target.value,
                                },
                              }))
                            }
                          />
                        </label>
                        <div className="qr-toggle-row">
                          <label className="qr-checkbox-label">
                            <input
                              type="checkbox"
                              checked={draft.disabled}
                              onChange={(event) =>
                                setSettingsDrafts((current) => ({
                                  ...current,
                                  [qr.id]: {
                                    ...draft,
                                    disabled: event.target.checked,
                                  },
                                }))
                              }
                            />
                            <span>Pause QR redirects</span>
                          </label>
                          {qr.pinProtected && (
                            <label className="qr-checkbox-label">
                              <input
                                type="checkbox"
                                checked={draft.clearPin}
                                onChange={(event) =>
                                  setSettingsDrafts((current) => ({
                                    ...current,
                                    [qr.id]: {
                                      ...draft,
                                      clearPin: event.target.checked,
                                      pin: event.target.checked
                                        ? ""
                                        : draft.pin,
                                    },
                                  }))
                                }
                              />
                              <span>Remove PIN</span>
                            </label>
                          )}
                        </div>
                      </div>
                      <div className="schedule-actions">
                        <button
                          type="button"
                          className="button button-primary compact-button"
                          onClick={() => void saveCoreSettings(qr)}
                          disabled={savingCoreQrId === qr.id}
                        >
                          {savingCoreQrId === qr.id
                            ? "Saving…"
                            : "Save settings"}
                        </button>
                      </div>
                    </div>

                    {qr.kind === "URL" ? (
                      <>
                        <ScheduleRedirectsEditor
                          compact
                          value={draftSchedules[qr.id] ?? null}
                          onChange={(next) =>
                            setDraftSchedules((current) => ({
                              ...current,
                              [qr.id]: next,
                            }))
                          }
                          defaultUrl={qr.defaultUrl}
                          onSave={() => void saveSchedule(qr)}
                          saving={savingQrId === qr.id}
                        />
                        <div className="resolve-test-bar">
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => void testResolve(qr)}
                          >
                            Test active redirect right now →
                          </button>
                          {resolved && (
                            <div className="resolve-test-result">
                              <strong>Resolves to:</strong>{" "}
                              <code>{resolved.targetUrl}</code>
                              <span>
                                {resolved.matchedRuleId
                                  ? `Matched window (${resolved.timezone})`
                                  : "Default destination (no active window)"}
                              </span>
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <p className="schedule-empty-note">
                        Scheduled redirects are available for URL QRs. Use
                        Dynamic Destination &amp; Privacy Locks above to update
                        this {qr.kind} code.
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {newFolderOpen && (
        <div
          className="auth-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setNewFolderOpen(false);
          }}
        >
          <section
            className="auth-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-folder-title"
          >
            <div className="panel-heading">
              <div>
                <h2 id="new-folder-title">New Folder</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setNewFolderOpen(false)}
                aria-label="Close new folder dialog"
              >
                ×
              </button>
            </div>
            <p className="muted">
              Group related QRs by campaign, storefront, or event.
            </p>
            <form className="auth-form" onSubmit={createFolder}>
              <label className="field">
                <span>Folder name</span>
                <input
                  value={folderName}
                  onChange={(event) => setFolderName(event.target.value)}
                  placeholder="Summer Menu 2026"
                  maxLength={80}
                  autoFocus
                  required
                />
              </label>
              <div className="field">
                <span>Accent color</span>
                <div className="color-swatch-row">
                  {FOLDER_COLORS.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      className={`color-swatch ${folderColor.toLowerCase() === swatch.toLowerCase() ? "active" : ""}`}
                      style={{ backgroundColor: swatch }}
                      onClick={() => setFolderColor(swatch)}
                      aria-label={`Select color ${swatch}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={folderColor}
                    onChange={(event) => setFolderColor(event.target.value)}
                    className="color-picker-mini"
                    aria-label="Custom folder color"
                  />
                </div>
              </div>
              {folderError && (
                <div className="notice notice-error" role="alert">
                  {folderError}
                </div>
              )}
              <button
                type="submit"
                className="button button-primary button-wide"
                disabled={folderBusy}
              >
                {folderBusy ? "Creating…" : "Create Folder"}
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
