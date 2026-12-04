import { useCallback, useEffect, useState } from "react";
import { API_BASE, apiRequest } from "../api";

type ApiKeyRow = {
  id: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  isActive: boolean;
  createdAt: string;
};

type CreatedApiKey = ApiKeyRow & {
  key: string;
};

type WebhookRow = {
  id: string;
  url: string;
  secretPreview: string;
  events: string[];
  isActive: boolean;
  createdAt: string;
};

type CreatedWebhook = WebhookRow & {
  secret: string;
};

type WebhookTestResult = {
  delivered: boolean;
  statusCode: number | null;
  attempts: number;
  durationMs: number;
  error?: string;
};

export function DevelopersPage() {
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyModalError, setKeyModalError] = useState<string>();
  const [revealedKey, setRevealedKey] = useState<CreatedApiKey | null>(null);

  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<CreatedWebhook | null>(
    null,
  );
  const [testingWebhookId, setTestingWebhookId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, WebhookTestResult>
  >({});

  const curlSnippet = `curl -X POST "${API_BASE}/api/v1/qrs" \\
  -H "Authorization: Bearer ${revealedKey?.key || "qry_live_YOUR_API_KEY"}" \\
  -H "Content-Type: application/json" \\
  -d '{"kind":"URL","title":"API Launch","url":"https://example.com"}'`;

  const loadDeveloperState = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const [keyRows, webhookRows] = await Promise.all([
        apiRequest<ApiKeyRow[]>("/api/developer/keys"),
        apiRequest<WebhookRow[]>("/api/developer/webhooks"),
      ]);
      setKeys(keyRows);
      setWebhooks(webhookRows);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load developer settings.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDeveloperState();
  }, [loadDeveloperState]);

  async function createApiKey(event: React.FormEvent) {
    event.preventDefault();
    if (!keyName.trim()) {
      setKeyModalError("Enter a name for this API key.");
      return;
    }
    setKeyBusy(true);
    setKeyModalError(undefined);
    try {
      const created = await apiRequest<CreatedApiKey>("/api/developer/keys", {
        method: "POST",
        body: JSON.stringify({ name: keyName.trim() }),
      });
      setRevealedKey(created);
      setKeys((current) => [
        {
          id: created.id,
          name: created.name,
          keyPrefix: created.keyPrefix,
          lastUsedAt: created.lastUsedAt,
          isActive: created.isActive,
          createdAt: created.createdAt,
        },
        ...current,
      ]);
      setKeyName("");
      setNotice(`Created API key "${created.name}".`);
    } catch (cause) {
      setKeyModalError(
        cause instanceof Error ? cause.message : "Could not create API key.",
      );
    } finally {
      setKeyBusy(false);
    }
  }

  async function revokeKey(key: ApiKeyRow) {
    setError(undefined);
    setNotice(undefined);
    try {
      await apiRequest(`/api/developer/keys/${encodeURIComponent(key.id)}`, {
        method: "DELETE",
      });
      setKeys((current) => current.filter((item) => item.id !== key.id));
      if (revealedKey?.id === key.id) setRevealedKey(null);
      setNotice(`Revoked API key "${key.name}".`);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not revoke API key.",
      );
    }
  }

  async function createWebhook(event: React.FormEvent) {
    event.preventDefault();
    if (!/^https?:\/\//i.test(webhookUrl.trim())) {
      setError("Enter a valid http:// or https:// webhook endpoint URL.");
      return;
    }
    setWebhookBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const created = await apiRequest<CreatedWebhook>(
        "/api/developer/webhooks",
        {
          method: "POST",
          body: JSON.stringify({
            url: webhookUrl.trim(),
            events: ["qr.scanned"],
          }),
        },
      );
      setRevealedSecret(created);
      setWebhooks((current) => [created, ...current]);
      setWebhookUrl("");
      setNotice("Webhook endpoint registered. Copy the signing secret below.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not register webhook.",
      );
    } finally {
      setWebhookBusy(false);
    }
  }

  async function testWebhook(webhook: WebhookRow) {
    setTestingWebhookId(webhook.id);
    setError(undefined);
    try {
      const result = await apiRequest<WebhookTestResult>(
        `/api/developer/webhooks/${encodeURIComponent(webhook.id)}/test`,
        { method: "POST" },
      );
      setTestResults((current) => ({ ...current, [webhook.id]: result }));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Webhook test failed.",
      );
    } finally {
      setTestingWebhookId(null);
    }
  }

  async function deleteWebhook(webhook: WebhookRow) {
    setError(undefined);
    setNotice(undefined);
    try {
      await apiRequest(
        `/api/developer/webhooks/${encodeURIComponent(webhook.id)}`,
        { method: "DELETE" },
      );
      setWebhooks((current) =>
        current.filter((item) => item.id !== webhook.id),
      );
      if (revealedSecret?.id === webhook.id) setRevealedSecret(null);
      setNotice("Webhook deleted.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not delete webhook.",
      );
    }
  }

  function copyText(value: string, label: string) {
    void navigator.clipboard
      .writeText(value)
      .then(() => setNotice(`Copied ${label} to clipboard.`));
  }

  return (
    <div className="developers-page">
      <div className="workspace-heading">
        <div>
          <h1>Developers (API)</h1>
          <p>
            Manage Bearer API keys for the `/api/v1/*` REST API and configure
            HMAC-signed webhooks for real-time scan events.
          </p>
        </div>
        <div className="dashboard-header-actions">
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              setKeyModalError(undefined);
              setRevealedKey(null);
              setKeyName("");
              setKeyModalOpen(true);
            }}
          >
            + Create API Key
          </button>
        </div>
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

      <div className="dev-grid">
        <section className="panel dev-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Authentication</span>
              <h2>Active API Keys</h2>
            </div>
            <span className="step-count">{keys.length} active</span>
          </div>

          <div className="bulk-table-wrap">
            <table className="bulk-table dev-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Key Prefix</th>
                  <th>Last Used</th>
                  <th>Created</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <>
                    <tr>
                      <td colSpan={5}>
                        <div className="skeleton-line" />
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={5}>
                        <div className="skeleton-line" />
                      </td>
                    </tr>
                  </>
                ) : keys.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="bulk-empty-cell">
                      No active API keys yet. Click &ldquo;+ Create API
                      Key&rdquo; to generate one.
                    </td>
                  </tr>
                ) : (
                  keys.map((key) => (
                    <tr key={key.id}>
                      <td>
                        <strong>{key.name}</strong>
                      </td>
                      <td>
                        <code>{key.keyPrefix}••••</code>
                      </td>
                      <td>
                        {key.lastUsedAt
                          ? new Date(key.lastUsedAt).toLocaleString()
                          : "Never"}
                      </td>
                      <td>{new Date(key.createdAt).toLocaleDateString()}</td>
                      <td className="dev-action-cell">
                        <button
                          type="button"
                          className="text-danger-btn"
                          onClick={() => void revokeKey(key)}
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel dev-panel dev-quickstart-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Quickstart</span>
              <h2>REST API v1</h2>
            </div>
            <button
              type="button"
              className="button button-secondary compact-button"
              onClick={() => copyText(curlSnippet, "curl quickstart")}
            >
              Copy curl
            </button>
          </div>
          <p className="muted dev-copy">
            Authenticate with <code>Authorization: Bearer qry_live_...</code>{" "}
            for <code>POST /api/v1/qrs</code>, <code>GET /api/v1/qrs</code>, and{" "}
            <code>GET /api/v1/qrs/:id/analytics</code>.
          </p>
          <pre className="dev-code-block">
            <code>{curlSnippet}</code>
          </pre>
        </section>
      </div>

      <section className="panel dev-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">Events</span>
            <h2>Outgoing Webhooks</h2>
          </div>
          <span className="step-count">5s timeout · 2 retries</span>
        </div>
        <p className="muted dev-copy">
          Receive async <code>qr.scanned</code> POST payloads signed with{" "}
          <code>X-Quarry-Signature</code> (HMAC-SHA256) whenever a QR link is
          resolved or scanned.
        </p>

        <form className="dev-webhook-form" onSubmit={createWebhook}>
          <input
            type="url"
            value={webhookUrl}
            onChange={(event) => setWebhookUrl(event.target.value)}
            placeholder="https://your-server.com/webhooks/quarry"
            aria-label="Webhook URL"
            required
          />
          <button
            type="submit"
            className="button button-primary"
            disabled={webhookBusy}
          >
            {webhookBusy ? "Adding…" : "Add Webhook"}
          </button>
        </form>

        {revealedSecret && (
          <div className="dev-one-time-banner" role="status">
            <div>
              <strong>One-time Webhook Signing Secret</strong>
              <p>
                Verify <code>X-Quarry-Signature: sha256=...</code> using this
                secret. It will not be shown in full again.
              </p>
              <code>{revealedSecret.secret}</code>
            </div>
            <button
              type="button"
              className="button button-secondary compact-button"
              onClick={() => copyText(revealedSecret.secret, "webhook secret")}
            >
              Copy secret
            </button>
          </div>
        )}

        <div className="bulk-table-wrap">
          <table className="bulk-table dev-table">
            <thead>
              <tr>
                <th>Endpoint URL</th>
                <th>Secret</th>
                <th>Events</th>
                <th>Last Test</th>
                <th aria-label="Webhook actions" />
              </tr>
            </thead>
            <tbody>
              {webhooks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="bulk-empty-cell">
                    No outgoing webhooks configured yet.
                  </td>
                </tr>
              ) : (
                webhooks.map((wh) => {
                  const testResult = testResults[wh.id];
                  return (
                    <tr key={wh.id}>
                      <td className="bulk-dest-cell" title={wh.url}>
                        <code>{wh.url}</code>
                      </td>
                      <td>
                        <code>{wh.secretPreview}</code>
                      </td>
                      <td>
                        <span className="schedule-badge">
                          {wh.events.join(", ")}
                        </span>
                      </td>
                      <td>
                        {testResult ? (
                          <span
                            className={`status-pill ${testResult.delivered ? "status-pill-good" : "status-pill-bad"}`}
                          >
                            {testResult.delivered
                              ? `HTTP ${testResult.statusCode} · ${testResult.durationMs}ms`
                              : `${testResult.error || "Failed"} (${testResult.attempts}x)`}
                          </span>
                        ) : (
                          <span className="muted">Not tested</span>
                        )}
                      </td>
                      <td className="dev-action-cell">
                        <div className="dev-row-actions">
                          <button
                            type="button"
                            className="button button-secondary compact-button"
                            onClick={() => void testWebhook(wh)}
                            disabled={testingWebhookId === wh.id}
                          >
                            {testingWebhookId === wh.id
                              ? "Testing…"
                              : "Test Webhook"}
                          </button>
                          <button
                            type="button"
                            className="text-danger-btn"
                            onClick={() => void deleteWebhook(wh)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {keyModalOpen && (
        <div
          className="auth-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setKeyModalOpen(false);
          }}
        >
          <section
            className="auth-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-key-title"
          >
            <div className="panel-heading">
              <div>
                <span className="eyebrow">Developer API</span>
                <h2 id="create-key-title">
                  {revealedKey ? "Save your API key" : "Create API Key"}
                </h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setKeyModalOpen(false)}
                aria-label="Close API key modal"
              >
                ×
              </button>
            </div>

            {revealedKey ? (
              <div className="dev-key-reveal">
                <div className="notice notice-error" role="alert">
                  Copy this raw API key now. Quarry stores only its SHA-256 hash
                  and will never show it again.
                </div>
                <div className="dev-key-box">
                  <code>{revealedKey.key}</code>
                </div>
                <div className="dev-modal-actions">
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => copyText(revealedKey.key, "API key")}
                  >
                    Copy key
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setKeyModalOpen(false)}
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form className="auth-form" onSubmit={createApiKey}>
                <p className="muted">
                  Keys use Bearer authentication and scope access to QR codes
                  created under this workspace.
                </p>
                <label className="field">
                  <span>Key name</span>
                  <input
                    value={keyName}
                    onChange={(event) => setKeyName(event.target.value)}
                    placeholder="Production Backend"
                    maxLength={80}
                    autoFocus
                    required
                  />
                </label>
                {keyModalError && (
                  <div className="notice notice-error" role="alert">
                    {keyModalError}
                  </div>
                )}
                <button
                  type="submit"
                  className="button button-primary button-wide"
                  disabled={keyBusy}
                >
                  {keyBusy ? "Generating…" : "Generate API Key"}
                </button>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
