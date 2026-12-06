import { useCallback, useEffect, useState } from "react";
import { API_BASE, apiRequest } from "../api";
import { Icon } from "./Icons";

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

export function DevelopersPage({
  onToast,
}: {
  onToast?: (message: string) => void;
}) {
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

  useEffect(() => {
    if (!keyModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setKeyModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyModalOpen]);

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
      onToast?.("API key revoked");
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
    void navigator.clipboard.writeText(value).then(() => {
      const msg = `Copied ${label}.`;
      setNotice(msg);
      onToast?.(msg);
    });
  }

  return (
    <div className="q-view">
      <div className="q-ph1">
        <div>
          <h2>API &amp; Webhooks</h2>
          <p className="q-mut">
            Generate Bearer keys for <code>/api/v1/*</code> and register
            HMAC-SHA256 webhooks for scan events.
          </p>
        </div>
        <button
          type="button"
          className="q-btn q-btn-pri"
          onClick={() => {
            setKeyModalError(undefined);
            setRevealedKey(null);
            setKeyName("");
            setKeyModalOpen(true);
          }}
        >
          + Generate API key
        </button>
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

      <div className="q-grid2 q-mb-md">
        <section className="q-card q-pn">
          <div className="q-row-between q-mb-sm">
            <h3>Active API keys</h3>
            <span className="q-mut q-tn">{keys.length} active</span>
          </div>

          {revealedKey && (
            <div className="q-key-banner" role="status">
              <div>
                <strong>Copy your key now — shown once</strong>
                <code>{revealedKey.key}</code>
              </div>
              <button
                type="button"
                className="q-btn q-btn-sm"
                onClick={() => copyText(revealedKey.key, "API key")}
              >
                Copy
              </button>
            </div>
          )}

          <div className="q-tw">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Prefix</th>
                  <th>Last used</th>
                  <th aria-label="Revoke" />
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={4} className="q-mut">
                      Loading API keys…
                    </td>
                  </tr>
                ) : keys.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="q-mut">
                      No active API keys yet. Generate one to call /api/v1/qrs.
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
                      <td className="q-tn">
                        {key.lastUsedAt
                          ? new Date(key.lastUsedAt).toLocaleDateString()
                          : "Never"}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="q-btn q-btn-sm q-btn-dng"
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

        <section className="q-card q-pn">
          <div className="q-row-between q-mb-sm">
            <h3>REST Quickstart</h3>
            <button
              type="button"
              className="q-btn q-btn-sm"
              onClick={() => copyText(curlSnippet, "curl snippet")}
            >
              <Icon name="copy" size={14} />
              Copy curl
            </button>
          </div>
          <p className="q-mut">
            Authenticate with <code>Authorization: Bearer qry_live_...</code>{" "}
            for <code>POST /api/v1/qrs</code>, <code>GET /api/v1/qrs</code>, and{" "}
            <code>GET /api/v1/qrs/:id/analytics</code>.
          </p>
          <pre className="q-pre">
            <code>{curlSnippet}</code>
          </pre>
        </section>
      </div>

      <section className="q-card q-pn">
        <div className="q-row-between q-mb-sm">
          <div>
            <h3>Outgoing webhooks</h3>
            <p className="q-mut">
              Async <code>qr.scanned</code> POST signed with{" "}
              <code>X-Quarry-Signature</code> (5s timeout, 2 retries).
            </p>
          </div>
        </div>

        <form className="q-webhook-row" onSubmit={createWebhook}>
          <input
            type="url"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://your-server.com/webhooks/quarry"
            aria-label="Webhook URL"
            required
          />
          <button
            type="submit"
            className="q-btn q-btn-pri"
            disabled={webhookBusy}
          >
            {webhookBusy ? "Adding…" : "Add webhook"}
          </button>
        </form>

        {revealedSecret && (
          <div className="q-key-banner" role="status">
            <div>
              <strong>One-time Webhook Signing Secret</strong>
              <code>{revealedSecret.secret}</code>
            </div>
            <button
              type="button"
              className="q-btn q-btn-sm"
              onClick={() => copyText(revealedSecret.secret, "webhook secret")}
            >
              Copy secret
            </button>
          </div>
        )}

        <div className="q-tw">
          <table>
            <thead>
              <tr>
                <th>Endpoint URL</th>
                <th>Secret</th>
                <th>Last test</th>
                <th aria-label="Webhook actions" />
              </tr>
            </thead>
            <tbody>
              {webhooks.length === 0 ? (
                <tr>
                  <td colSpan={4} className="q-mut">
                    No outgoing webhooks registered yet.
                  </td>
                </tr>
              ) : (
                webhooks.map((wh) => {
                  const testResult = testResults[wh.id];
                  return (
                    <tr key={wh.id}>
                      <td>
                        <code>{wh.url}</code>
                      </td>
                      <td>
                        <code>{wh.secretPreview}</code>
                      </td>
                      <td>
                        {testResult ? (
                          <span
                            className={`q-status ${testResult.delivered ? "q-status-ok" : "q-status-bad"}`}
                          >
                            {testResult.delivered
                              ? `HTTP ${testResult.statusCode} · ${testResult.durationMs}ms`
                              : `${testResult.error || "Failed"} (${testResult.attempts}x)`}
                          </span>
                        ) : (
                          <span className="q-mut">Not tested</span>
                        )}
                      </td>
                      <td>
                        <div className="q-row">
                          <button
                            type="button"
                            className="q-btn q-btn-sm"
                            onClick={() => void testWebhook(wh)}
                            disabled={testingWebhookId === wh.id}
                          >
                            {testingWebhookId === wh.id ? "Testing…" : "Test"}
                          </button>
                          <button
                            type="button"
                            className="q-btn q-btn-sm q-btn-dng"
                            onClick={() => void deleteWebhook(wh)}
                          >
                            Remove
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
          className="q-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setKeyModalOpen(false);
          }}
        >
          <section
            className="q-card q-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-key-title"
          >
            <div className="q-row-between q-mb-sm">
              <h3 id="create-key-title">
                {revealedKey ? "Save your API key" : "Create API key"}
              </h3>
              <button
                type="button"
                className="q-btn q-btn-sm"
                onClick={() => setKeyModalOpen(false)}
                aria-label="Close modal"
              >
                <Icon name="x" size={14} />
              </button>
            </div>

            {revealedKey ? (
              <div className="q-form-stack">
                <p className="q-mut">
                  Copy this raw key now. Quarry stores only its SHA-256 hash and
                  will never show it again.
                </p>
                <div className="q-key-banner">
                  <code>{revealedKey.key}</code>
                </div>
                <div className="q-row-between">
                  <button
                    type="button"
                    className="q-btn q-btn-pri"
                    onClick={() => copyText(revealedKey.key, "API key")}
                  >
                    Copy key
                  </button>
                  <button
                    type="button"
                    className="q-btn"
                    onClick={() => setKeyModalOpen(false)}
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form className="q-form-stack" onSubmit={createApiKey}>
                <label className="q-field">
                  <span>Key name</span>
                  <input
                    type="text"
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                    placeholder="Production Backend"
                    maxLength={80}
                    autoFocus
                    required
                  />
                </label>
                {keyModalError && (
                  <div className="q-notice q-notice-err" role="alert">
                    {keyModalError}
                  </div>
                )}
                <button
                  type="submit"
                  className="q-btn q-btn-pri q-btn-wide"
                  disabled={keyBusy}
                >
                  {keyBusy ? "Generating…" : "Generate API key"}
                </button>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
