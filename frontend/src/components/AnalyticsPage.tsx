import { useCallback, useEffect, useMemo, useState } from "react";
import { API_BASE, apiRequest, type Folder } from "../api";
import { Icon } from "./Icons";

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

type CityRow = {
  city: string;
  count: number;
  share: number;
};

type AnalyticsSummary = {
  totalQrs: number;
  totalScans: number;
  loggedEvents: number;
  uniqueScans: number;
  byPlatform: Record<string, number>;
  byCity?: Record<string, number>;
  topCities?: CityRow[];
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
  const [testingScan, setTestingScan] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [rangeDays, setRangeDays] = useState<7 | 14>(14);
  const [hoverPoint, setHoverPoint] = useState<{
    x: number;
    y: number;
    label: string;
  } | null>(null);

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
    const total = Math.max(
      1,
      entries.reduce((acc, [, count]) => acc + count, 0),
    );
    return entries.map(([key, count]) => ({
      key,
      label: PLATFORM_LABELS[key] || key,
      count,
      pct: Math.round((count / total) * 100),
    }));
  }, [summary]);

  const cityRows = useMemo<CityRow[]>(() => {
    if (!summary) return [];
    if (summary.topCities && summary.topCities.length > 0) {
      return summary.topCities;
    }
    const map = summary.byCity || {};
    const entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
    const total = Math.max(
      1,
      entries.reduce((acc, [, count]) => acc + count, 0),
    );
    return entries.slice(0, 10).map(([city, count]) => ({
      city,
      count,
      share: Math.round((count / total) * 100),
    }));
  }, [summary]);

  const daySeries = useMemo(() => {
    const out: Array<{ day: string; shortDay: string; count: number }> = [];
    const byDay = summary?.byDay || {};
    const now = new Date();
    for (let i = rangeDays - 1; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setUTCDate(now.getUTCDate() - i);
      const iso = d.toISOString().slice(0, 10);
      out.push({
        day: iso,
        shortDay: iso.slice(5),
        count: byDay[iso] ?? 0,
      });
    }
    return out;
  }, [summary, rangeDays]);

  const chartGeometry = useMemo(() => {
    const W = 640;
    const H = 220;
    const padX = 24;
    const padTop = 18;
    const padBot = 30;
    const max = Math.max(1, ...daySeries.map((d) => d.count)) * 1.15;
    const px = (i: number) =>
      padX + (daySeries.length > 1 ? (i * (W - padX * 2)) / (daySeries.length - 1) : 0);
    const py = (v: number) => H - padBot - (v / max) * (H - padTop - padBot);
    const points = daySeries.map((d, i) => ({
      ...d,
      x: px(i),
      y: py(d.count),
    }));
    const polyPts = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const areaPts = `${px(0).toFixed(1)},${H - padBot} ${polyPts} ${px(points.length - 1).toFixed(1)},${H - padBot}`;
    const guides = [0.25, 0.5, 0.75].map((ratio) => H - padBot - ratio * (H - padTop - padBot));
    return { W, H, padX, padBot, points, polyPts, areaPts, guides };
  }, [daySeries]);

  const topPlatform = platformRows[0]?.label ?? "—";
  const topQr = summary?.topQrs?.[0];

  async function runTestScan(slug: string) {
    setTestingScan(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const response = await fetch(
        `${API_BASE}/q/${encodeURIComponent(slug)}?format=json`,
        { headers: { Accept: "application/json" } },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.error?.message || "Test scan failed.");
      }
      setNotice(`Recorded a test scan on /q/${slug}.`);
      await loadSummary();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not run test scan.",
      );
    } finally {
      setTestingScan(false);
    }
  }

  return (
    <div className="q-view">
      <div className="q-ph1">
        <div>
          <h2>Analytics</h2>
          <p className="q-mut">
            Deduplicated scan activity, devices, and top cities across all hosted
            QRs.
          </p>
        </div>
        <div className="q-row">
          <div className="q-seg2" role="group" aria-label="Time range">
            <button
              type="button"
              className={rangeDays === 7 ? "on" : ""}
              onClick={() => setRangeDays(7)}
            >
              7 days
            </button>
            <button
              type="button"
              className={rangeDays === 14 ? "on" : ""}
              onClick={() => setRangeDays(14)}
            >
              14 days
            </button>
          </div>
          <button
            type="button"
            className="q-btn"
            onClick={() => void loadSummary()}
            disabled={loading}
          >
            <Icon name="refresh" size={16} />
            Refresh
          </button>
          <button type="button" className="q-btn q-btn-pri" onClick={onCreateQr}>
            Open Studio
          </button>
        </div>
      </div>

      {error && (
        <div className="q-notice q-notice-err" role="alert">
          <Icon name="x" size={16} />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="q-notice q-notice-ok" role="status">
          <Icon name="check" size={16} />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="q-card q-empty">
          <p className="q-mut">Loading analytics summary…</p>
        </div>
      ) : !summary || summary.totalQrs === 0 ? (
        <div className="q-card q-empty">
          <h3>No hosted QR codes yet</h3>
          <p className="q-mut">
            Create your first hosted QR in Studio, then click Test Scan or scan
            the link to record live device and city analytics.
          </p>
          <button type="button" className="q-btn q-btn-pri" onClick={onCreateQr}>
            Create QR in Studio
          </button>
        </div>
      ) : (
        <div className="q-ana-stack">
          <div className="q-kp">
            <div className="q-card q-kp-card">
              <span className="q-kp-lbl">Total scans</span>
              <b className="q-tn">{summary.totalScans.toLocaleString()}</b>
              <small>Deduplicated 1/min per IP</small>
            </div>
            <div className="q-card q-kp-card">
              <span className="q-kp-lbl">Unique visitors</span>
              <b className="q-tn">{summary.uniqueScans.toLocaleString()}</b>
              <small>HMAC-hashed IPs only</small>
            </div>
            <div className="q-card q-kp-card">
              <span className="q-kp-lbl">Active QRs</span>
              <b className="q-tn">{summary.totalQrs.toLocaleString()}</b>
              <small>Hosted dynamic codes</small>
            </div>
            <div className="q-card q-kp-card">
              <span className="q-kp-lbl">Top device</span>
              <b className="q-kp-sm">{topPlatform}</b>
              <small>{summary.loggedEvents} logged events</small>
            </div>
          </div>

          {summary.totalScans === 0 && topQr && (
            <div className="q-card q-test-scan-banner">
              <div>
                <b>Ready for your first scan</b>
                <p className="q-mut">
                  Trigger a Test Scan on <code>/q/{topQr.slug}</code> to verify
                  analytics and device tracking live.
                </p>
              </div>
              <div className="q-row">
                <button
                  type="button"
                  className="q-btn q-btn-pri"
                  disabled={testingScan}
                  onClick={() => void runTestScan(topQr.slug)}
                >
                  {testingScan ? "Scanning…" : "Test Scan"}
                </button>
                <a
                  className="q-btn"
                  href={`/q/${topQr.slug}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open /q/{topQr.slug}
                </a>
              </div>
            </div>
          )}

          <div className="q-an-grid">
            <section className="q-card q-pn">
              <div className="q-row-between q-mb-sm">
                <b>Scan trend ({rangeDays} days)</b>
                <span className="q-mut q-tn">
                  {daySeries.reduce((s, d) => s + d.count, 0)} scans
                </span>
              </div>
              <div
                className="q-chart"
                onPointerLeave={() => setHoverPoint(null)}
              >
                <svg
                  viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
                  role="img"
                  aria-label="Scan trend chart"
                >
                  <defs>
                    <linearGradient id="qChartGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#5a4bf2" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="#5a4bf2" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {chartGeometry.guides.map((gy, idx) => (
                    <line
                      key={idx}
                      x1={chartGeometry.padX}
                      x2={chartGeometry.W - chartGeometry.padX}
                      y1={gy}
                      y2={gy}
                      stroke="rgba(20,23,31,0.07)"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                  ))}
                  <polygon
                    className="q-ar2"
                    points={chartGeometry.areaPts}
                    fill="url(#qChartGrad)"
                  />
                  <polyline
                    className="q-ln"
                    points={chartGeometry.polyPts}
                    fill="none"
                    stroke="#14171f"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {chartGeometry.points.map((pt, idx) => (
                    <g key={pt.day}>
                      <circle cx={pt.x} cy={pt.y} r={3.5} fill="#14171f" />
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={10}
                        fill="#14171f"
                        fillOpacity={0.001}
                        onPointerEnter={() =>
                          setHoverPoint({
                            x: (pt.x / chartGeometry.W) * 100,
                            y: (pt.y / chartGeometry.H) * 100,
                            label: `${pt.count} scans · ${pt.shortDay}`,
                          })
                        }
                      />
                      {(idx === 0 ||
                        idx === Math.floor(chartGeometry.points.length / 2) ||
                        idx === chartGeometry.points.length - 1) && (
                        <text
                          x={pt.x}
                          y={chartGeometry.H - 8}
                          textAnchor={
                            idx === 0
                              ? "start"
                              : idx === chartGeometry.points.length - 1
                                ? "end"
                                : "middle"
                          }
                          fontSize="11"
                          fontWeight="600"
                          fill="#566074"
                        >
                          {pt.shortDay}
                        </text>
                      )}
                    </g>
                  ))}
                </svg>
                {hoverPoint && (
                  <div
                    className="q-tt q-tn"
                    style={{
                      left: `${hoverPoint.x}%`,
                      top: `${hoverPoint.y}%`,
                    }}
                  >
                    {hoverPoint.label}
                  </div>
                )}
              </div>
            </section>

            <section className="q-card q-pn">
              <div className="q-row-between q-mb-sm">
                <b>Devices</b>
                <span className="q-mut q-tn">{summary.loggedEvents} events</span>
              </div>
              {platformRows.length === 0 ? (
                <p className="q-mut">
                  No device scans logged yet. Run a Test Scan above to inspect
                  browser User-Agent detection.
                </p>
              ) : (
                <div className="q-bars">
                  {platformRows.map((row) => (
                    <div className="q-br" key={row.key}>
                      <div>
                        <span>{row.label}</span>
                        <span className="q-tn">{row.pct}%</span>
                      </div>
                      <span>
                        <i style={{ width: `${Math.max(4, row.pct)}%` }} />
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="q-an-grid">
            <section className="q-card q-pn">
              <div className="q-row-between q-mb-sm">
                <b>Top cities</b>
                <span className="q-mut q-tn">{cityRows.length} locations</span>
              </div>
              {cityRows.length === 0 ? (
                <p className="q-mut">
                  City geolocation headers appear here once scans arrive through
                  your edge proxy.
                </p>
              ) : (
                <div className="q-tw">
                  <table>
                    <thead>
                      <tr>
                        <th>City</th>
                        <th className="q-tn">Scans</th>
                        <th className="q-tn">Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cityRows.map((c) => (
                        <tr key={c.city}>
                          <td>{c.city}</td>
                          <td className="q-tn">{c.count.toLocaleString()}</td>
                          <td className="q-tn">{c.share}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="q-card q-pn">
              <div className="q-row-between q-mb-sm">
                <b>Top performing QRs</b>
                <span className="q-mut q-tn">Top {summary.topQrs.length}</span>
              </div>
              <div className="q-tw">
                <table>
                  <thead>
                    <tr>
                      <th>QR</th>
                      <th>Kind</th>
                      <th className="q-tn">Scans</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {summary.topQrs.map((qr) => (
                      <tr key={qr.id}>
                        <td>
                          <strong>{qr.title || `/${qr.slug}`}</strong>
                          <div className="q-mut q-sub">/q/{qr.slug}</div>
                        </td>
                        <td>
                          <span className="q-tag">{qr.kind}</span>
                        </td>
                        <td className="q-tn">
                          <strong>{qr.scanCount.toLocaleString()}</strong>
                        </td>
                        <td>
                          <div className="q-row">
                            <button
                              type="button"
                              className="q-btn q-btn-sm"
                              disabled={testingScan}
                              onClick={() => void runTestScan(qr.slug)}
                            >
                              Test Scan
                            </button>
                            <a
                              className="q-btn q-btn-sm"
                              href={`/q/${qr.slug}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Open
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
