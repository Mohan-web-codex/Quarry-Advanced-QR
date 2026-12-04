import { useEffect, useMemo, useState, type ChangeEvent, type DragEvent } from "react";
import JSZip from "jszip";
import {
  API_BASE,
  apiRequest,
  ctaLabelFor,
  defaultStyleConfig,
  formatRateLimitMessage,
  getOwnerToken,
  type CtaTemplate,
  type Folder,
  type StylePreset,
  type StylePresetConfig,
} from "../api";
import {
  buildSummaryCsv,
  parseCsvText,
  parseSpreadsheetBuffer,
  safeZipFilename,
  SAMPLE_BULK_CSV,
  validateDraftRow,
  type BulkCreatedItem,
  type BulkDraftRow,
} from "../bulk-parser";
import { buildSvg, downloadBlob, renderPngBlob } from "../qr-render";

type BulkApiResponse = {
  created: BulkCreatedItem[];
  errors: Array<{ rowIndex: number; label?: string; message: string }>;
};

export function BulkGenerator() {
  const [rows, setRows] = useState<BulkDraftRow[]>(() =>
    parseCsvText(SAMPLE_BULK_CSV).slice(0, 2),
  );
  const [sourceName, setSourceName] = useState("Starter rows (or drop a CSV / XLSX file)");
  const [dragging, setDragging] = useState(false);

  const [presets, setPresets] = useState<StylePreset[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [ctaTemplate, setCtaTemplate] = useState<CtaTemplate>("NONE");
  const [customCtaLabel, setCustomCtaLabel] = useState("");
  const [defaultFolderId, setDefaultFolderId] = useState("");
  const [exportFormat, setExportFormat] = useState<"PNG" | "SVG">("PNG");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [lastZip, setLastZip] = useState<{
    blob: Blob;
    created: BulkCreatedItem[];
  }>();

  useEffect(() => {
    void apiRequest<StylePreset[]>("/api/presets")
      .then(setPresets)
      .catch(() => undefined);
    void apiRequest<Folder[]>("/api/folders")
      .then(setFolders)
      .catch(() => undefined);
  }, []);

  const activeStyle: StylePresetConfig = useMemo(() => {
    if (!selectedPresetId) return defaultStyleConfig;
    const preset = presets.find((item) => item.id === selectedPresetId);
    if (!preset) return defaultStyleConfig;
    return {
      ...defaultStyleConfig,
      ...preset.config,
      blend: {
        ...defaultStyleConfig.blend,
        ...(preset.config.blend || {}),
      },
    };
  }, [presets, selectedPresetId]);

  const effectiveCtaLabel = useMemo(() => {
    if (ctaTemplate !== "NONE") {
      return ctaLabelFor(ctaTemplate, customCtaLabel);
    }
    if (selectedPresetId) {
      return ctaLabelFor(activeStyle.frameStyle, activeStyle.customCtaLabel);
    }
    return "";
  }, [ctaTemplate, customCtaLabel, selectedPresetId, activeStyle]);

  const rowStatuses = useMemo(
    () => rows.map((row) => validateDraftRow(row, rows)),
    [rows],
  );
  const validCount = useMemo(
    () => rowStatuses.filter((status) => status === null).length,
    [rowStatuses],
  );
  const invalidCount = rows.length - validCount;

  function selectPreset(nextPresetId: string) {
    setSelectedPresetId(nextPresetId);
    if (!nextPresetId) return;
    const preset = presets.find((item) => item.id === nextPresetId);
    if (preset) {
      setCtaTemplate(preset.config.frameStyle);
      setCustomCtaLabel(preset.config.customCtaLabel || "");
    }
  }

  async function ingestFile(file: File) {
    setError(undefined);
    setNotice(undefined);
    setLastZip(undefined);
    try {
      const lower = file.name.toLowerCase();
      let parsed: BulkDraftRow[];
      if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
        parsed = parseSpreadsheetBuffer(await file.arrayBuffer());
      } else {
        parsed = parseCsvText(await file.text());
      }
      if (parsed.length === 0) {
        setError(
          "No rows found. Make sure your file includes label and targetUrl columns.",
        );
        return;
      }
      setRows(parsed.slice(0, 100));
      setSourceName(`${file.name} (${Math.min(parsed.length, 100)} rows)`);
      setNotice(`Loaded ${Math.min(parsed.length, 100)} rows from ${file.name}.`);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not read that CSV/Excel file.",
      );
    }
  }

  function onFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void ingestFile(file);
    event.target.value = "";
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void ingestFile(file);
  }

  function updateRow(id: string, patch: Partial<BulkDraftRow>) {
    setRows((current) =>
      current.map((row) =>
        row.id === id ? { ...row, ...patch, serverError: undefined } : row,
      ),
    );
  }

  function addBlankRow() {
    setRows((current) => [
      ...current,
      {
        id: `row-${Date.now()}-${current.length}`,
        label: "",
        targetUrl: "",
        customSlug: "",
        folderId: "",
      },
    ]);
  }

  function removeRow(id: string) {
    setRows((current) => current.filter((row) => row.id !== id));
  }

  function downloadSampleCsv() {
    downloadBlob(
      new Blob([SAMPLE_BULK_CSV], { type: "text/csv;charset=utf-8" }),
      "quarry-bulk-template.csv",
    );
  }

  async function buildZipArchive(created: BulkCreatedItem[]): Promise<Blob> {
    const zip = new JSZip();
    const usedNames = new Set<string>();
    const ext = exportFormat === "SVG" ? "svg" : "png";

    for (const item of created) {
      const filename = safeZipFilename(item.label, item.slug, ext, usedNames);
      if (exportFormat === "SVG") {
        const svg = buildSvg(
          item.shortUrl,
          null,
          activeStyle.blend.opacity,
          activeStyle.blend.scale,
          { x: activeStyle.blend.offsetX, y: activeStyle.blend.offsetY },
          effectiveCtaLabel,
          activeStyle,
        );
        zip.file(filename, svg);
      } else {
        const pngBlob = await renderPngBlob(
          item.shortUrl,
          effectiveCtaLabel,
          activeStyle,
        );
        zip.file(filename, pngBlob);
      }
    }

    zip.file("quarry-bulk-summary.csv", buildSummaryCsv(created));
    return zip.generateAsync({ type: "blob" });
  }

  async function generateAndDownloadZip() {
    if (rows.length === 0) {
      setError("Add or upload at least one row before generating.");
      return;
    }
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const payloadRows = rows.map((row) => ({
        label: row.label.trim(),
        targetUrl: row.targetUrl.trim(),
        customSlug: row.customSlug.trim().toLowerCase() || undefined,
        folderId: row.folderId.trim() || defaultFolderId || undefined,
      }));

      const response = await fetch(`${API_BASE}/api/qrs/bulk`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Quarry-Owner-Token": getOwnerToken(),
        },
        body: JSON.stringify({ rows: payloadRows }),
      });
      const data = (await response.json().catch(() => ({}))) as BulkApiResponse & {
        error?: { message?: string };
        retryAfterSeconds?: number;
      };

      if (response.status === 429 || response.status >= 500) {
        throw new Error(
          formatRateLimitMessage(response.status, data, "Bulk generation failed."),
        );
      }

      const errorByIndex = new Map<number, string>();
      for (const rowErr of data.errors || []) {
        errorByIndex.set(rowErr.rowIndex, rowErr.message);
      }

      if (errorByIndex.size > 0) {
        setRows((current) =>
          current.map((row, idx) => ({
            ...row,
            serverError: errorByIndex.get(idx),
          })),
        );
      }

      const created = data.created || [];
      if (created.length === 0) {
        throw new Error(
          data.errors?.[0]?.message ||
            data?.error?.message ||
            "No valid rows could be created. Fix the highlighted rows and try again.",
        );
      }

      const zipBlob = await buildZipArchive(created);
      setLastZip({ blob: zipBlob, created });
      downloadBlob(zipBlob, "quarry-bulk-qrs.zip");

      const errNote =
        data.errors && data.errors.length > 0
          ? ` (${data.errors.length} row${data.errors.length === 1 ? "" : "s"} had validation errors.)`
          : "";
      setNotice(
        `Created ${created.length} dynamic QR${created.length === 1 ? "" : "s"} and downloaded quarry-bulk-qrs.zip.${errNote}`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Bulk QR generation failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bulk-page">
      <div className="workspace-heading">
        <div>
          <h1>Bulk QR Generator</h1>
          <p>
            Upload a CSV or Excel sheet, review and edit rows inline, apply a
            saved style, and download every QR in one ZIP archive.
          </p>
        </div>
        <div className="dashboard-header-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={downloadSampleCsv}
          >
            Download Sample CSV
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => void generateAndDownloadZip()}
            disabled={busy || rows.length === 0}
          >
            {busy
              ? "Generating ZIP…"
              : `Generate ${validCount} QR${validCount === 1 ? "" : "s"} & ZIP`}
          </button>
        </div>
      </div>

      <div className="bulk-top-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Step 01</span>
              <h2>Upload CSV or Excel</h2>
            </div>
            <span className="step-count">{rows.length} rows</span>
          </div>
          <label
            className={`drop-zone bulk-drop-zone ${dragging ? "dragging" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <input
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={onFileInput}
            />
            <strong>{sourceName}</strong>
            <small>
              Drag &amp; drop `.csv` or `.xlsx` with columns{" "}
              <code>label</code>, <code>targetUrl</code>,{" "}
              <code>customSlug</code>
            </small>
            <span className="drop-link">Choose spreadsheet</span>
          </label>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Step 02</span>
              <h2>Batch Styling &amp; Export</h2>
            </div>
            <span className="step-count">{exportFormat}</span>
          </div>
          <div className="bulk-options-grid">
            <label className="field">
              <span>Saved Style Preset</span>
              <select
                value={selectedPresetId}
                onChange={(event) => selectPreset(event.target.value)}
                aria-label="Bulk style preset"
              >
                <option value="">Default Quarry</option>
                {presets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>CTA Frame</span>
              <select
                value={ctaTemplate}
                onChange={(event) =>
                  setCtaTemplate(event.target.value as CtaTemplate)
                }
                aria-label="Bulk CTA frame"
              >
                <option value="NONE">None</option>
                <option value="SCAN_ME">Scan Me</option>
                <option value="OPEN_MENU">Open Menu</option>
                <option value="OPEN_FORM">Open Form</option>
                <option value="PAY_HERE">Pay Here</option>
                <option value="CUSTOM">Custom label</option>
              </select>
            </label>
            {ctaTemplate === "CUSTOM" && (
              <label className="field">
                <span>Custom CTA label</span>
                <input
                  value={customCtaLabel}
                  onChange={(event) => setCustomCtaLabel(event.target.value)}
                  placeholder="e.g. Open Guide"
                  maxLength={32}
                />
              </label>
            )}
            <label className="field">
              <span>Default Folder</span>
              <select
                value={defaultFolderId}
                onChange={(event) => setDefaultFolderId(event.target.value)}
                aria-label="Default campaign folder"
              >
                <option value="">Uncategorized</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span>Export Format</span>
              <div className="bulk-format-toggle" role="group" aria-label="Bulk export format">
                <button
                  type="button"
                  className={exportFormat === "PNG" ? "active" : ""}
                  onClick={() => setExportFormat("PNG")}
                >
                  PNG
                </button>
                <button
                  type="button"
                  className={exportFormat === "SVG" ? "active" : ""}
                  onClick={() => setExportFormat("SVG")}
                >
                  SVG
                </button>
              </div>
            </div>
          </div>
        </section>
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

      <section className="panel bulk-table-panel">
        <div className="bulk-table-head">
          <div>
            <h2>Editable Preview Table</h2>
            <small>
              {validCount} valid · {invalidCount} needing attention
            </small>
          </div>
          <div className="dashboard-header-actions">
            <button
              type="button"
              className="button button-secondary compact-button"
              onClick={addBlankRow}
            >
              + Add row
            </button>
            <button
              type="button"
              className="button button-secondary compact-button"
              onClick={() => {
                setRows([]);
                setLastZip(undefined);
              }}
              disabled={rows.length === 0}
            >
              Clear table
            </button>
          </div>
        </div>

        <div className="bulk-table-wrap">
          <table className="bulk-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Label</th>
                <th>Target URL</th>
                <th>Custom Slug</th>
                <th>Folder</th>
                <th>Status</th>
                <th aria-label="Remove row" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="bulk-empty-cell">
                    No rows loaded. Upload a CSV/XLSX file or click &ldquo;+ Add
                    row&rdquo;.
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => {
                  const rowError = rowStatuses[index];
                  return (
                    <tr key={row.id} className={rowError ? "row-invalid" : ""}>
                      <td className="bulk-index">{index + 1}</td>
                      <td>
                        <input
                          value={row.label}
                          onChange={(event) =>
                            updateRow(row.id, { label: event.target.value })
                          }
                          placeholder="Campaign label"
                          aria-label={`Row ${index + 1} label`}
                        />
                      </td>
                      <td>
                        <input
                          type="url"
                          value={row.targetUrl}
                          onChange={(event) =>
                            updateRow(row.id, { targetUrl: event.target.value })
                          }
                          placeholder="https://example.com/page"
                          aria-label={`Row ${index + 1} target URL`}
                        />
                      </td>
                      <td>
                        <input
                          value={row.customSlug}
                          onChange={(event) =>
                            updateRow(row.id, {
                              customSlug: event.target.value.toLowerCase(),
                            })
                          }
                          placeholder="optional-slug"
                          aria-label={`Row ${index + 1} custom slug`}
                        />
                      </td>
                      <td>
                        <select
                          value={row.folderId || defaultFolderId}
                          onChange={(event) =>
                            updateRow(row.id, { folderId: event.target.value })
                          }
                          aria-label={`Row ${index + 1} folder`}
                        >
                          <option value="">Uncategorized</option>
                          {folders.map((folder) => (
                            <option key={folder.id} value={folder.id}>
                              {folder.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        {rowError ? (
                          <span className="status-pill status-pill-bad">
                            {rowError}
                          </span>
                        ) : (
                          <span className="status-pill status-pill-good">
                            Valid
                          </span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="text-danger-btn"
                          onClick={() => removeRow(row.id)}
                          aria-label={`Remove row ${index + 1}`}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {lastZip && (
        <section className="panel bulk-results-panel">
          <div className="bulk-table-head">
            <div>
              <h2>Generated Batch ({lastZip.created.length})</h2>
              <small>
                Bundled into <code>quarry-bulk-qrs.zip</code> with{" "}
                <code>quarry-bulk-summary.csv</code>.
              </small>
            </div>
            <button
              type="button"
              className="button button-primary compact-button"
              onClick={() => downloadBlob(lastZip.blob, "quarry-bulk-qrs.zip")}
            >
              Download ZIP again
            </button>
          </div>
          <div className="bulk-table-wrap">
            <table className="bulk-table">
              <thead>
                <tr>
                  <th>Label</th>
                  <th>Slug</th>
                  <th>Short Link</th>
                  <th>Destination</th>
                </tr>
              </thead>
              <tbody>
                {lastZip.created.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.label}</strong>
                    </td>
                    <td>
                      <code>/{item.slug}</code>
                    </td>
                    <td>
                      <a href={`/q/${item.slug}`} target="_blank" rel="noreferrer">
                        {item.shortUrl}
                      </a>
                    </td>
                    <td className="bulk-dest-cell">{item.targetUrl}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
