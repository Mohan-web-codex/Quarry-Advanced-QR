import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest, type Folder } from "../api";

type TopQrItem = {
  id: string;
  slug: string;
  kind: string;
  title: string | null;
  publicUrl: string;
  scanCount: number;
  disabled: boolean;
  folder: Folder | null;
  createdAt: string;
};

type AnalyticsSummary = {
  totalQrs: number;
  totalScans: number;
  loggedEvents: number;
  uniqueScans: number;
  byPlatform: Record<string, number>;
  byDay: Record<string, number>;
  topQrs: TopQrItem[];
};

const PLATFORM_LABELS: Record<string, string> = {
  ios: "iOS",
  android: "Android",
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
  other: "Other",
  unknown: "Unknown",
};

export function AnalyticsPage({
  onCreateQr,
}: {
  onCreateQr: () => void;
}) {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const data = await apiRequest<AnalyticsSummary>(
        "/api/qrs/analytics/summary",
      );
      setSummary(data);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load scan analytics.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const platformRows = useMemo(() => {
    if (!summary) return [];
    const entries = Object.entries(summary.byPlatform).sort(
      (a, b) => b[1] - a[1],
    );
    const max = Math.max(1, ...entries.map(([, count]) => count));
    return entries.map(([key, count]) => ({
      key,
      label: PLATFORM_LABELS[key] || key,
      count,
      pct: Math.round((count / max) * 100),
    }));
  }, [summary]);

  const dayRows = useMemo(() => {
    if (!summary) return [];
    const entries = Object.entries(summary.byDay)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-14);
    const max = Math.max(1, ...entries.map(([, count]) => count));
    return entries.map(([day, count]) => ({
      day,
      shortDay: day.slice(5),
      count,
      pct: Math.max(8, Math.round((count / max) * 100)),
    }));
  }, [summary]);

  const topPlatform = platformRows[0]?.label ?? "—";

  return (
    <div className="analytics-page">
      <div className="workspace-heading">
        <div>
          <h1>Scan Analytics</h1>
          <p>
            Real-time scan activity, deduplicated visitor counts, and device
            breakdowns across your hosted QRs.
          </p>
        </div>
        <div className="dashboard-header-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void loadSummary()}
            disabled={loading}
          >
            Refresh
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

      {error && (
        <div className="notice notice-error dashboard-notice" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="analytics-skeletons" aria-busy="true">
          <div className="analytics-kpi-grid">
            <div className="panel skeleton-card" />
            <div className="panel skeleton-card" />
            <div className="panel skeleton-card" />
            <div className="panel skeleton-card" />
          </div>
          <div className="panel skeleton-panel-tall" />
        </div>
      ) : !summary || summary.totalQrs === 0 ? (
        <div className="panel dashboard-empty">
          <h3>No analytics data yet</h3>
          <p>
            Create a hosted URL, Media, or Multi-Link QR in the Studio and scan
            it to start recording device and daily scan trends.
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
        <>
          <div className="analytics-kpi-grid">
            <div className="panel kpi-card">
              <span className="kpi-label">Total Scans</span>
              <strong className="kpi-value tabular-nums">
                {summary.totalScans.toLocaleString()}
              </strong>
              <small>Deduplicated 1/min per IP</small>
            </div>
            <div className="panel kpi-card">
              <span className="kpi-label">Unique Visitors</span>
              <strong className="kpi-value tabular-nums">
                {summary.uniqueScans.toLocaleString()}
              </strong>
              <small>HMAC-hashed IPs only</small>
            </div>
            <div className="panel kpi-card">
              <span className="kpi-label">Hosted QRs</span>
              <strong className="kpi-value tabular-nums">
                {summary.totalQrs.toLocaleString()}
              </strong>
              <small>Active &amp; archived links</small>
            </div>
            <div className="panel kpi-card">
              <span className="kpi-label">Top Platform</span>
              <strong className="kpi-value">{topPlatform}</strong>
              <small>Detected via User-Agent</small>
            </div>
          </div>

          <div className="analytics-charts-grid">
            <section className="panel dev-panel">
              <div className="panel-heading">
                <div>
                  <h2>Daily Scan Activity</h2>
                </div>
                <span className="step-count tabular-nums">
                  {dayRows.length} active {dayRows.length === 1 ? "day" : "days"}
                </span>
              </div>
              {dayRows.length === 0 ? (
                <p className="muted">
                  No scan events logged yet. Open any `/q/:slug` link to test.
                </p>
              ) : (
                <div className="day-bars" role="img" aria-label="Daily scan counts">
                  {dayRows.map((item) => (
                    <div className="day-bar-col" key={item.day}>
                      <span className="day-bar-count tabular-nums">
                        {item.count}
                      </span>
                      <div className="day-bar-track">
                        <div
                          className="day-bar-fill"
                          style={{ height: `${item.pct}%` }}
                          title={`${item.day}: ${item.count} scans`}
                        />
                      </div>
                      <span className="day-bar-label tabular-nums">
                        {item.shortDay}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="panel dev-panel">
              <div className="panel-heading">
                <div>
                  <h2>Devices &amp; OS</h2>
                </div>
                <span className="step-count tabular-nums">
                  {summary.loggedEvents} events
                </span>
              </div>
              {platformRows.length === 0 ? (
                <p className="muted">No device scans recorded yet.</p>
              ) : (
                <div className="platform-bars">
                  {platformRows.map((row) => (
                    <div className="platform-bar-row" key={row.key}>
                      <div className="platform-bar-meta">
                        <span>{row.label}</span>
                        <strong className="tabular-nums">{row.count}</strong>
                      </div>
                      <div className="score-bar platform-bar-track">
                        <span style={{ width: `${row.pct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="panel dev-panel">
            <div className="panel-heading">
              <div>
                <h2>Top Performing QRs</h2>
              </div>
              <span className="step-count tabular-nums">
                Top {summary.topQrs.length}
              </span>
            </div>
            <div className="bulk-table-wrap">
              <table className="bulk-table">
                <thead>
                  <tr>
                    <th>Title / Slug</th>
                    <th>Kind</th>
                    <th>Folder</th>
                    <th>Status</th>
                    <th>Scans</th>
                    <th aria-label="Open link" />
                  </tr>
                </thead>
                <tbody>
                  {summary.topQrs.map((qr) => (
                    <tr key={qr.id}>
                      <td>
                        <strong>{qr.title || `/${qr.slug}`}</strong>
                        <div className="table-subline">/{qr.slug}</div>
                      </td>
                      <td>
                        <span className="kind-badge">{qr.kind}</span>
                      </td>
                      <td>
                        {qr.folder ? (
                          <span className="folder-tag">
                            <span
                              className="folder-dot"
                              style={{ backgroundColor: qr.folder.color }}
                            />
                            {qr.folder.name}
                          </span>
                        ) : (
                          <span className="muted">Uncategorized</span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`status-pill ${qr.disabled ? "status-pill-bad" : "status-pill-good"}`}
                        >
                          {qr.disabled ? "Disabled" : "Active"}
                        </span>
                      </td>
                      <td className="tabular-nums">
                        <strong>{qr.scanCount.toLocaleString()}</strong>
                      </td>
                      <td className="dev-action-cell">
                        <a
                          className="button button-secondary compact-button"
                          href={`/q/${qr.slug}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
